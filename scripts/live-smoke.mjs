/**
 * Bounded read-only smoke test of the public BestPrice MCP endpoint.
 * Not part of `npm test` (that suite stays offline). CI runs this script directly.
 */
import { readFileSync } from 'node:fs';

const ENDPOINT = 'https://mcp.bestprice.gr/mcp';
const HEALTH = 'https://mcp.bestprice.gr/healthz';
const TOOLS = [
  'get_shopping_decision',
  'search_products',
  'compare_offers',
  'get_price_history',
  'optimize_basket',
  'check_deal',
];
const server = JSON.parse(readFileSync(new URL('../server.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const USER_AGENT = `bestprice-mcp-live-smoke/${pkg.version}`;

const fail = message => {
  console.error(`live-smoke: ${message}`);
  process.exit(1);
};

async function post(body, accept = 'application/json') {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept,
      'user-agent': USER_AGENT,
      'X-MCP-Client-Name': 'bestprice-release-canary',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (json?.jsonrpc !== '2.0' || json.id !== body.id)
    fail(`No matching JSON-RPC response for ${body.method}`);
  return { status: response.status, json };
}

let health;
try {
  const response = await fetch(HEALTH, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(15_000),
  });
  health = await response.json();
  if (!response.ok || health.ok !== true) {
    fail(`healthz HTTP ${response.status} ok=${health?.ok}`);
  }
  if (health.version !== server.version) {
    fail(`healthz version ${health.version} did not match server.json ${server.version}`);
  }
} catch (error) {
  fail(`healthz request failed: ${error.message}`);
}

if (process.exitCode) process.exit(process.exitCode);

const init = await post({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'bestprice-mcp-live-smoke', version: server.version },
  },
});
const info = init.json?.result?.serverInfo;
if (init.status !== 200 || info?.name !== 'bestprice-agent-commerce') {
  fail(`initialize status ${init.status} server ${info?.name ?? '?'}`);
}
if (info?.version !== server.version) {
  fail(`initialize version ${info?.version ?? '?'} did not match server.json ${server.version}`);
}

const listed = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
const names = (listed.json?.result?.tools ?? []).map(tool => tool.name);
const sameTools = [...names].sort().join(',') === [...TOOLS].sort().join(',');
if (listed.status !== 200 || !sameTools) {
  fail(`tools/list status ${listed.status} names ${names.join(',') || '(none)'}`);
}
for (const tool of listed.json?.result?.tools ?? []) {
  if (tool.annotations?.readOnlyHint !== true || tool.annotations?.destructiveHint !== false) {
    fail(`${tool.name} annotations are not read-only`);
  }
}

const decisionInput = listed.json.result.tools.find(t => t.name === 'get_shopping_decision').inputSchema;
if (
  decisionInput.properties.request_state?.type !== 'string' ||
  decisionInput.properties.skip_clarification?.type !== 'boolean' ||
  decisionInput.properties.history
) {
  fail('Unexpected shopping follow-up inputs');
}

const search = await post({
  jsonrpc: '2.0',
  id: 3,
  method: 'tools/call',
  params: { name: 'search_products', arguments: { query: 'Sony WH-1000XM5', limit: 2 } },
});
const products = search.json?.result?.structuredContent?.products;
if (
  search.status !== 200 ||
  search.json?.result?.isError ||
  !Array.isArray(products) ||
  products.length < 1
) {
  fail(`search_products status ${search.status} isError ${search.json?.result?.isError ?? '?'}`);
}

// Explicit opt-in because a live recommendation consumes a Shopping Brain request.
if (process.argv.includes('--shopping-reply')) {
  const decide = async (id, args) => {
    const { status, json } = await post({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'get_shopping_decision', arguments: args },
    });
    const data = json.result?.structuredContent;
    if (status !== 200 || json.result?.isError || !data) fail(`Shopping decision failed at step ${id}`);
    return data;
  };
  const question = await decide(4, { message: 'Θέλω να αγοράσω laptop. Τι προτείνεις;' });
  if (
    question.outcome !== 'clarification' ||
    !question.clarifications?.some(item => item.question) ||
    typeof question.request_state !== 'string' ||
    !question.request_state.trim()
  ) {
    fail('The laptop request needs a question and a continuation');
  }
  const answer = await decide(5, {
    message: 'Σπουδές και γραφείο, έως 600 ευρώ',
    request_state: question.request_state,
  });
  const pick = answer.products?.find(item => item.product_id === answer.recommended_product_id);
  if (
    answer.outcome !== 'recommendation' ||
    !Number.isFinite(pick?.price_from) ||
    pick.price_from <= 0 ||
    pick.price_from > 600
  ) {
    fail('The reply needs a recommendation within the stated item budget');
  }
  console.log('live-smoke: shopping reply within budget');
}

if (!process.exitCode) {
  console.log(
    `live-smoke: ok version ${health.version} revision ${health.revision} tools ${names.length} search ${products.length}`,
  );
}
