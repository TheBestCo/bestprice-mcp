import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  decidePublication,
  execute,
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

test('same-version metadata drift and registry failures are not treated as success', async () => {
  const drifted = { ...manifest, description: `${manifest.description} changed` };
  await assert.rejects(
    decidePublication(manifest, async () => jsonResponse(200, { server: drifted })),
    error => error instanceof PublishDecisionError && /different metadata/u.test(error.message),
  );
  await assert.rejects(
    decidePublication(manifest, async () => jsonResponse(200, { server: { ...manifest, extra: true } })),
    error => error instanceof PublishDecisionError && /different metadata/u.test(error.message),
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

test('the workflow records the decision and does not publish during a skip', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'bp-registry-publish-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = path.join(directory, 'output');
  await writeFile(output, '');
  const action = await execute({ GITHUB_OUTPUT: output }, async () =>
    jsonResponse(200, { server: structuredClone(manifest) }),
  );
  assert.equal(action, 'skip');
  assert.equal(await readFile(output, 'utf8'), 'action=skip\n');

  const workflow = await readFile(path.join(ROOT, '.github/workflows/publish-mcp-registry.yml'), 'utf8');
  assert.match(workflow, /node scripts\/publish-mcp-registry\.mjs/u);
  assert.match(workflow, /needs\.decide\.outputs\.action == 'publish'/u);
  assert.match(workflow, /environment: mcp-registry/u);
  assert.match(workflow, /mcp-publisher publish server\.json/u);
  assert.doesNotMatch(workflow, /mcp-publisher status|deprecated/u);
  assert.equal(SERVER_NAME, 'gr.bestprice/mcp');
});
