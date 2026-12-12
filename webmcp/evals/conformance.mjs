import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  compareInputSurfaces,
  compareSurfaces,
  DEFAULT_STOREFRONT_ROOT,
  packagePageTools,
  readStorefrontSurface,
  renderStorefrontManifest,
  STOREFRONT_PAGE_TYPES,
  surfaceIndex,
} from '../src/contract-parity.js';
import {
  createTools,
  PAGE_TOOL_NAMES,
  TOOL_DEFINITIONS,
  TOOL_NAMES,
  WEBMCP_CONTRACT_VERSION,
} from '../src/contracts.js';

// Mandatory release check. No snapshot fallback or skip when source/PHP is absent.
const root = resolve(process.argv[2] || DEFAULT_STOREFRONT_ROOT);

/* The pages' registrations against the published contract: every field, words included. */
const source = readStorefrontSurface(root);
const published = surfaceIndex(Object.values(TOOL_DEFINITIONS));
assert.deepEqual(compareSurfaces(source.surface, published), []);

/* The manifest the site serves (/webmcp.json), rendered by the storefront's own PHP builder: the same
 * contract version, tools in the same order, the same page lists, words and output schemas, and the
 * same inputs an agent validates against (its field descriptions keep the Node mirror's wording). */
const { webmcp, registry } = renderStorefrontManifest(root);
// A maintainer can include the gateway's published mirror without loading its services.
if (process.argv[3]) {
  const gateway = JSON.parse(readFileSync(resolve(process.argv[3]), 'utf8'));
  assert.deepEqual(gateway, webmcp, 'gateway WebMCP inventory differs from the storefront');
}
assert.equal(webmcp.version, WEBMCP_CONTRACT_VERSION);
assert.deepEqual(webmcp.toolNames, [...TOOL_NAMES]);
assert.deepEqual(
  packagePageTools(Object.fromEntries(webmcp.pages.map(entry => [entry.page, entry.tools]))),
  PAGE_TOOL_NAMES,
);
const served = surfaceIndex(
  webmcp.tools.map(tool => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.input_schema,
    outputSchema: tool.output_schema,
  })),
);
assert.deepEqual(compareInputSurfaces(source.surface, served), []);
for (const name of TOOL_NAMES) {
  for (const field of ['title', 'description', 'outputSchema']) {
    assert.deepEqual(served[name][field], published[name][field], `${name}.${field}`);
  }
}
/* Each page's wording: its own (pages[].descriptions) where it has any, the tool's otherwise — what
 * createTools registers on that page type. */
for (const entry of webmcp.pages) {
  const registered = createTools({ page: STOREFRONT_PAGE_TYPES[entry.page], execute: () => {} });
  for (const tool of registered) {
    assert.equal(
      entry.descriptions?.[tool.name] ?? served[tool.name].description,
      tool.description,
      `${entry.page}: ${tool.name}.description`,
    );
  }
}
/* Every tool the manifest lists is at the contract's version (contract 2.1: `2.1.0`). */
for (const tool of webmcp.tools)
  assert.equal(tool.version, `${WEBMCP_CONTRACT_VERSION}.0`, `${tool.name}.version`);

/* The public registry and the page discovery document share the same tools. */
assert.deepEqual(
  registry.tools.map(tool => tool.name),
  [...TOOL_NAMES],
);
for (const tool of registry.tools) {
  assert.equal(tool.description, published[tool.name].description, `registry ${tool.name}.description`);
  assert.deepEqual(
    tool.output_schema,
    published[tool.name].outputSchema,
    `registry ${tool.name}.outputSchema`,
  );
  assert.deepEqual(tool.version, `${WEBMCP_CONTRACT_VERSION}.0`, `registry ${tool.name}.version`);
}
assert.deepEqual(
  compareInputSurfaces(
    source.surface,
    surfaceIndex(registry.tools.map(tool => ({ name: tool.name, inputSchema: tool.input_schema }))),
  ),
  [],
);
assert.deepEqual(Object.keys(registry).sort(), [
  'auth',
  'manifest_version',
  'origin',
  'pricing',
  'tools',
  'updated_at',
]);
assert.equal(registry.updated_at, webmcp.updated_at);
assert.equal(registry.origin, webmcp.origin);
assert.deepEqual(registry.auth, { requires_login: false });
assert.deepEqual(registry.pricing, { model: 'free' });
assert.ok(Array.isArray(webmcp.scanPages) && webmcp.scanPages.length > 0, 'discovery scan paths');
for (const path of webmcp.scanPages) assert.match(path, /^\/(?!\/)/u, 'same-origin scan path');

console.log(
  `Contract ${webmcp.version}: all ${TOOL_NAMES.length} runtime, PHP discovery, registry and published contracts agree.`,
);
