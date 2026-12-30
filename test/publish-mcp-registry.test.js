import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  decidePublication,
  execute,
  inspectPublication,
  PublishDecisionError,
  SERVER_NAME,
  VERSION_URL,
} from '../scripts/publish-mcp-registry.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = path.join(ROOT, 'scripts/publish-mcp-registry.mjs');
const run = promisify(execFile);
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
  assert.match(workflow, /MCP_PUBLISHER_VERSION: v1\.8\.59/u);
  assert.match(workflow, /mcp-publisher validate server\.json --offline/u);
  const loginAt = workflow.indexOf('./mcp-publisher login dns');
  const onlineAt = workflow.indexOf('./mcp-publisher validate server.json --online');
  const publishAt = workflow.indexOf('./mcp-publisher publish server.json');
  assert.ok(loginAt > 0 && loginAt < onlineAt && onlineAt < publishAt);
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/u);
  assert.doesNotMatch(workflow, /mcp-publisher status|deprecated/u);
  assert.equal(SERVER_NAME, 'gr.bestprice/mcp');
});

async function runCliWithMockFetch(directory, name, mockFetchSource) {
  const preload = path.join(directory, `${name}-preload.mjs`);
  const output = path.join(directory, `${name}-output`);
  await writeFile(preload, `globalThis.fetch = ${mockFetchSource};\n`);
  await writeFile(output, '');
  let exitCode = 0;
  let stderr = '';
  try {
    await run(process.execPath, ['--import', pathToFileURL(preload).href, SCRIPT], {
      cwd: ROOT,
      env: { ...process.env, GITHUB_OUTPUT: output },
    });
  } catch (error) {
    exitCode = error.code;
    stderr = error.stderr ?? '';
  }
  return { exitCode, stderr, outputText: await readFile(output, 'utf8') };
}

test('malformed registry JSON fails closed with a non-zero exit and never sets skip=true', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'bp-registry-malformed-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const output = path.join(directory, 'execute-output');
  await writeFile(output, '');
  await assert.rejects(
    execute({ GITHUB_OUTPUT: output }, async () => ({
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    })),
    error => error instanceof PublishDecisionError && /not JSON/u.test(error.message),
  );
  assert.equal(await readFile(output, 'utf8'), '');

  const cli = await runCliWithMockFetch(
    directory,
    'malformed',
    "async () => ({ status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } })",
  );
  assert.notEqual(cli.exitCode, 0);
  assert.match(cli.stderr, /Registry response was not JSON\./u);
  assert.equal(cli.outputText, '');
  assert.doesNotMatch(cli.outputText, /skip=true/u);
});

test('registry body.server name or version mismatch fails closed with a non-zero exit and never sets skip=true', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'bp-registry-mismatch-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const cases = [
    { label: 'name-mismatch', server: { ...manifest, name: 'gr.other/mcp' } },
    { label: 'version-mismatch', server: { ...manifest, version: '0.0.1' } },
  ];

  for (const { label, server } of cases) {
    const output = path.join(directory, `${label}-execute-output`);
    await writeFile(output, '');
    await assert.rejects(
      execute({ GITHUB_OUTPUT: output }, async () => jsonResponse(200, { server })),
      error =>
        error instanceof PublishDecisionError &&
        error.message === `Registry response was not ${SERVER_NAME}@${manifest.version}.`,
    );
    assert.equal(await readFile(output, 'utf8'), '');

    const cli = await runCliWithMockFetch(
      directory,
      label,
      `async () => ({ status: 200, json: async () => (${JSON.stringify({ server })}) })`,
    );
    assert.notEqual(cli.exitCode, 0);
    assert.match(
      cli.stderr,
      new RegExp(
        `Registry response was not ${SERVER_NAME.replace('/', '\\/')}@${manifest.version.replaceAll('.', '\\.')}\\.`,
        'u',
      ),
    );
    assert.equal(cli.outputText, '');
    assert.doesNotMatch(cli.outputText, /skip=true/u);
  }
});
