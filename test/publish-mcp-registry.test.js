import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  decidePublication,
  execute,
  inspectPublication,
  PublishDecisionError,
  SERVER_NAME,
  VERSION_URL,
} from '../scripts/publish-mcp-registry.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(await readFile(path.join(ROOT, 'server.json'), 'utf8'));

function jsonResponse(status, body) {
  return {
    status,
    json: async () => body,
  };
}

test('an identical published version is skipped and a missing version is published', async () => {
  const seen = [];
  const fetchImpl = async url => {
    seen.push(url);
    return jsonResponse(200, { server: structuredClone(manifest), _meta: { published: true } });
  };
  assert.equal(await decidePublication(manifest, fetchImpl), 'skip');
  assert.deepEqual(seen, [`${VERSION_URL}/${manifest.version}`]);

  assert.equal(
    await decidePublication(manifest, async () => jsonResponse(404, { error: 'missing' })),
    'publish',
  );
});

test('already-published non-remote metadata drift skips cleanly while remote drift and registry failures fail', async () => {
  const drifted = { ...manifest, description: `${manifest.description} changed` };
  assert.deepEqual(await inspectPublication(manifest, async () => jsonResponse(200, { server: drifted })), {
    action: 'skip',
    changedFields: ['description'],
  });
  assert.deepEqual(
    await inspectPublication(manifest, async () =>
      jsonResponse(200, { server: { ...manifest, extra: true } }),
    ),
    { action: 'skip', changedFields: ['extra'] },
  );
  await assert.rejects(
    decidePublication(manifest, async () =>
      jsonResponse(200, {
        server: {
          ...manifest,
          remotes: [{ type: 'streamable-http', url: 'https://other.example/mcp' }],
        },
      }),
    ),
    error => error instanceof PublishDecisionError && /different remotes/u.test(error.message),
  );
  await assert.rejects(
    decidePublication(manifest, async () => jsonResponse(500, {})),
    error => error instanceof PublishDecisionError && /HTTP 500/u.test(error.message),
  );
  await assert.rejects(
    decidePublication(manifest, async () => jsonResponse(302, {})),
    error => error instanceof PublishDecisionError && /HTTP 302/u.test(error.message),
  );
  await assert.rejects(
    decidePublication(manifest, async () => {
      throw new Error('https://user:secret@registry.example/private');
    }),
    error =>
      error instanceof PublishDecisionError &&
      /before a response/u.test(error.message) &&
      !/secret/u.test(error.message),
  );
  await assert.rejects(
    decidePublication({ ...manifest, name: 'gr.other/mcp' }, async () => jsonResponse(404, {})),
    PublishDecisionError,
  );
});

test('the workflow records action and skip outputs and gates publish on both', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'bp-registry-publish-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const skipOutput = path.join(directory, 'skip-output');
  await writeFile(skipOutput, '');
  const skipAction = await execute({ GITHUB_OUTPUT: skipOutput }, async () =>
    jsonResponse(200, { server: structuredClone(manifest) }),
  );
  assert.equal(skipAction, 'skip');
  assert.equal(await readFile(skipOutput, 'utf8'), 'action=skip\nskip=true\n');

  const driftedOutput = path.join(directory, 'drifted-output');
  await writeFile(driftedOutput, '');
  const driftedAction = await execute({ GITHUB_OUTPUT: driftedOutput }, async () =>
    jsonResponse(200, { server: { ...manifest, description: 'Older 4-tool description.' } }),
  );
  assert.equal(driftedAction, 'skip');
  assert.equal(await readFile(driftedOutput, 'utf8'), 'action=skip\nskip=true\n');

  const publishOutput = path.join(directory, 'publish-output');
  await writeFile(publishOutput, '');
  const publishAction = await execute({ GITHUB_OUTPUT: publishOutput }, async () =>
    jsonResponse(404, { error: 'missing' }),
  );
  assert.equal(publishAction, 'publish');
  assert.equal(await readFile(publishOutput, 'utf8'), 'action=publish\nskip=false\n');

  const workflow = await readFile(path.join(ROOT, '.github/workflows/publish-mcp-registry.yml'), 'utf8');
  assert.match(workflow, /node scripts\/publish-mcp-registry\.mjs/u);
  assert.match(workflow, /skip: \$\{\{ steps\.decision\.outputs\.skip \}\}/u);
  assert.match(
    workflow,
    /needs\.decide\.outputs\.action == 'publish' && needs\.decide\.outputs\.skip != 'true'/u,
  );
  assert.match(workflow, /environment: mcp-registry/u);
  assert.match(workflow, /mcp-publisher publish server\.json/u);
  assert.doesNotMatch(workflow, /mcp-publisher status|deprecated/u);
  assert.equal(SERVER_NAME, 'gr.bestprice/mcp');
});
