/** Bind the storefront's generated definitions to each host's executor. */
import { STOREFRONT_CATALOG, STOREFRONT_PAGES, WEBMCP_CONTRACT_VERSION } from './storefront-catalog.js';

export { WEBMCP_CONTRACT_VERSION };

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const PAGE_TOOL_NAMES = deepFreeze(STOREFRONT_PAGES);

export const TOOL_DEFINITIONS = deepFreeze(
  Object.fromEntries(
    Object.entries(STOREFRONT_CATALOG).map(([name, definition]) => [name, { name, ...definition }]),
  ),
);

/** Every distinct tool name across all pages. */
export const TOOL_NAMES = Object.freeze(Object.keys(TOOL_DEFINITIONS));

// Fail at module load if the page lists and the definitions ever drift apart.
for (const [page, names] of Object.entries(PAGE_TOOL_NAMES)) {
  for (const name of names) {
    if (!Object.hasOwn(TOOL_DEFINITIONS, name))
      throw new Error(`Page "${page}" lists an undefined WebMCP tool: ${name}`);
  }
}
for (const name of TOOL_NAMES) {
  if (!Object.values(PAGE_TOOL_NAMES).some(names => names.includes(name))) {
    throw new Error(`WebMCP tool "${name}" is defined but exposed on no page`);
  }
}

/**
 * Builds the WebMCP tool objects for a page.
 *
 * @param {{ page: 'home' | 'listing' | 'product' | 'site', execute: (name: string, args: object, options?: { signal?: AbortSignal }) => unknown }} options
 * @returns {Array<{ name: string, title: string, description: string, annotations: object, inputSchema: object, outputSchema: object, execute: (args: object, options?: { signal?: AbortSignal }) => unknown }>}
 * @throws {TypeError} for an unknown page type or a non-callable executor.
 */
export function createTools({ page, execute }) {
  if (!Object.hasOwn(PAGE_TOOL_NAMES, page)) throw new TypeError(`Unknown WebMCP page type: ${page}`);
  if (typeof execute !== 'function') throw new TypeError('WebMCP execute must be a function.');
  // The registration runtime supplies an invocation-owned signal here. Dropping the options
  // hides cancelled results but lets a cooperative page handler continue its later effects.
  return PAGE_TOOL_NAMES[page].map(name => {
    const { pageDescriptions, ...definition } = TOOL_DEFINITIONS[name];
    return {
      ...definition,
      description: pageDescriptions?.[page] ?? definition.description,
      execute: (args, options) => execute(name, args, options),
    };
  });
}
