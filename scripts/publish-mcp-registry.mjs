/**
 * Decide whether server.json still needs a registry publish.
 * Published versions in the official MCP Registry are immutable: an already-published
 * exact version is a skip (with a warning if non-remote metadata drifted), not an error.
 * Remote endpoint drift on an already-published version and every registry/transport
 * failure still fail.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

export const SERVER_NAME = 'gr.bestprice/mcp';
export const VERSION_URL = `https://registry.modelcontextprotocol.io/v0.1/servers/${encodeURIComponent(SERVER_NAME)}/versions`;

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/u;

export class PublishDecisionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PublishDecisionError';
  }
}

function manifestVersion(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new PublishDecisionError('server.json is not a registry manifest.');
  }
  if (manifest.name !== SERVER_NAME) {
    throw new PublishDecisionError(`Refusing to publish "${manifest.name ?? 'an unnamed server'}".`);
  }
  if (typeof manifest.version !== 'string' || !VERSION_PATTERN.test(manifest.version)) {
    throw new PublishDecisionError('server.json version is not a dotted number.');
  }
  return manifest.version;
}

function changedTopLevelFields(published, manifest) {
  const keys = new Set([...Object.keys(published), ...Object.keys(manifest)]);
  return [...keys].filter(key => !isDeepStrictEqual(published[key], manifest[key])).sort();
}

export async function inspectPublication(manifest, fetchImpl) {
  const version = manifestVersion(manifest);
  const url = `${VERSION_URL}/${encodeURIComponent(version)}`;
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new PublishDecisionError('Registry request failed before a response was received.');
  }
  if (response?.status === 404) return { action: 'publish', changedFields: [] };
  if (response?.status !== 200) {
    throw new PublishDecisionError(`Registry request failed with HTTP ${response?.status ?? 'unknown'}.`);
  }
  let body;
  try {
    body = await response.json();
  } catch {
    throw new PublishDecisionError('Registry response was not JSON.');
  }
  const published = body?.server;
  if (published?.name !== SERVER_NAME || published?.version !== version) {
    throw new PublishDecisionError(`Registry response was not ${SERVER_NAME}@${version}.`);
  }
  if (!isDeepStrictEqual(published.remotes, manifest.remotes)) {
    throw new PublishDecisionError(
      `${SERVER_NAME}@${version} is already published with different remotes; bump server.json version to publish endpoint changes.`,
    );
  }
  const changedFields = isDeepStrictEqual(published, manifest)
    ? []
    : changedTopLevelFields(published, manifest);
  return { action: 'skip', changedFields };
}

export async function decidePublication(manifest, fetchImpl) {
  const { action } = await inspectPublication(manifest, fetchImpl);
  return action;
}

function readManifest() {
  return JSON.parse(readFileSync(new URL('../server.json', import.meta.url), 'utf8'));
}

export async function execute(env = process.env, fetchImpl = globalThis.fetch) {
  const manifest = readManifest();
  const { action, changedFields } = await inspectPublication(manifest, fetchImpl);
  if (action === 'skip' && changedFields.length > 0) {
    console.log(
      `::warning::${SERVER_NAME}@${manifest.version} is already published with different metadata (${changedFields.join(', ')}); skipping because published MCP Registry versions are immutable. Bump server.json version to publish updated metadata.`,
    );
  } else {
    console.log(
      action === 'skip'
        ? `${SERVER_NAME}@${manifest.version} is already published with identical metadata; skipping.`
        : `${SERVER_NAME}@${manifest.version} is not in the registry; publishing.`,
    );
  }
  if (env.GITHUB_OUTPUT) {
    appendFileSync(env.GITHUB_OUTPUT, `action=${action}\nskip=${action === 'skip'}\n`);
  }
  return action;
}

function invokedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  try {
    await execute();
  } catch (error) {
    console.error(
      error instanceof PublishDecisionError ? error.message : 'Registry publish decision failed.',
    );
    process.exitCode = 1;
  }
}
