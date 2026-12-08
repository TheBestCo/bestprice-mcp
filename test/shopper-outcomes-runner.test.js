/** Installed SDK + synthetic HTTP envelopes; no external network or commercial events. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CASES, DOCUMENT_USER_AGENT, PROBE_CLIENT, PROBE_VERSION } from '../scripts/shopper-outcomes.js';
import {
  describeRouteError,
  edgeBlockedSummary,
  routeProblemSummary,
  runShopperOutcomes,
} from '../scripts/shopper-outcomes.mjs';

const REVISION = 'a'.repeat(40);
const names = ['get_shopping_decision', 'search_products', 'compare_offers', 'get_price_history'];
const titles = [
  'Sony WH-1000XM5',
  'Apple iPhone 16 128GB',
  'Logitech MX Master 3S',
  'Ακουστικά',
  'External SSD 1TB',
  'Logitech MX Master 3S 910-006559',
];
const tools = names.map(name => ({
  name,
  description: 'Synthetic fixture',
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: 'object' },
  outputSchema: {
    type: 'object',
    required: ['currency', 'locale'],
    properties: { currency: { const: 'EUR' }, locale: { const: 'el-GR' } },
  },
}));

function fixture({
  client = 'bestprice_canary',
  merchantRedirect = false,
  empty = false,
  summaryLinks = true,
  malformed = false,
  opaque = false,
  routeStatus = 302,
  documentStatus = 200,
  routeThrow = null,
} = {}) {
  const requests = [];
  const tokens = [];
  const fetchImpl = async (input, options) => {
    assert.equal(options.redirect, 'manual');
    const request = new Request(input, options);
    assert.equal(request.headers.get('x-mcp-client-name'), PROBE_CLIENT);
    assert.equal(request.headers.get('x-mcp-client-version'), PROBE_VERSION);
    const userAgent = request.headers.get('user-agent');
    if (request.url.startsWith('https://www.bestprice.gr/item/')) {
      assert.equal(userAgent, DOCUMENT_USER_AGENT);
      assert.match(request.headers.get('accept') ?? '', /text\/html/u);
    } else {
      assert.equal(userAgent, `${PROBE_CLIENT}/${PROBE_VERSION}`);
    }
    requests.push({ url: request.url, method: request.method });
    const headers = { 'content-type': 'application/json', 'x-bestprice-revision': REVISION };
    if (request.url.endsWith('/healthz')) {
      return Response.json({ ok: true, disabled: false, revision: REVISION }, { headers });
    }
    if (request.url.startsWith('https://www.bestprice.gr/agent/r/')) {
      if (routeThrow) throw routeThrow;
      const token = request.url.split('/').at(-1);
      const claims = token.includes('.')
        ? JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
        : null;
      const productId = new URL(request.url).pathname.split('/')[3];
      return new Response(null, {
        status: routeStatus,
        headers: {
          location: merchantRedirect
            ? 'https://merchant.invalid/charge'
            : `https://www.bestprice.gr/item/${claims ? claims.product_path : `${productId}/product`}.html?bpref=mcp`,
        },
      });
    }
    if (request.url.startsWith('https://www.bestprice.gr/item/')) {
      assert.equal(new URL(request.url).search, '');
      if (documentStatus !== 200) return new Response('blocked', { status: documentStatus });
      return new Response(
        `<html><head><link rel="canonical" href="${request.url}"></head><body>Product</body></html>`,
      );
    }
    assert.equal(request.url, 'https://mcp.bestprice.gr/mcp');
    if (request.method === 'GET') return new Response(null, { status: 405, headers });
    const body = await request.json();
    if (body.method === 'notifications/initialized') return new Response(null, { status: 202, headers });
    let payload;
    if (body.method === 'initialize') {
      assert.equal(body.params.clientInfo.name, PROBE_CLIENT);
      payload = {
        protocolVersion: '2025-11-25',
        capabilities: { tools: {} },
        serverInfo: { name: 'bestprice-agent-commerce', version: '1.8.1' },
      };
    } else if (body.method === 'tools/list') payload = { tools };
    else {
      assert.equal(body.method, 'tools/call');
      assert.equal(body.params.name, 'search_products');
      const index = CASES.findIndex(item => item.query === body.params.arguments.query);
      assert.ok(index >= 0);
      const now = Math.floor(Date.now() / 1000);
      const id = 2147483648 + index + 10;
      const claims = {
        v: 1,
        purpose: 'landing',
        source: 'mcp',
        client,
        tool: 'search_products',
        cluster_id: index + 10,
        product_path: `${id}/product-${index}`,
        iat: now,
        exp: now + 600,
      };
      const token = opaque
        ? (() => {
            const clientBytes = Buffer.from('bestprice_canary', 'ascii');
            const payload = Buffer.alloc(43 + clientBytes.length, index + 3);
            payload[0] = 2;
            payload[1] = 1;
            payload[42] = clientBytes.length;
            clientBytes.copy(payload, 43);
            return Buffer.concat([payload, Buffer.alloc(16, 6)]).toString('base64url');
          })()
        : `v1.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${'x'.repeat(43)}`;
      tokens.push(token);
      const product = {
        product_id: `bp_${id}`,
        title: titles[index],
        variant: 'Black',
        price_from: 50,
        bestprice_url: opaque
          ? `https://www.bestprice.gr/agent/r/${id}/${token}`
          : `https://www.bestprice.gr/agent/r/${token}`,
      };
      const value = {
        currency: 'EUR',
        locale: 'el-GR',
        total_matches: empty ? 0 : 1,
        products: empty ? [] : [product],
        search_mode: 'catalog_ranked',
      };
      const summary = `${product.title} Black χωρίς μεταφορικά${summaryLinks ? `\n${product.bestprice_url}` : ''}`;
      payload = {
        structuredContent: value,
        content: [{ type: 'text', text: `${summary}\nStructured result (JSON):\n${JSON.stringify(value)}` }],
      };
    }
    return malformed && body.method === 'tools/call'
      ? new Response('not JSON', { headers })
      : Response.json({ jsonrpc: '2.0', id: body.id, result: payload }, { headers });
  };
  return { fetchImpl, requests, tokens };
}

test('six real-SDK searches and three guarded machine routes complete with no merchant request', async () => {
  const harness = fixture();
  const report = await runShopperOutcomes(harness);
  assert.equal(report.passed, true, JSON.stringify(report));
  assert.equal(report.qualification, false);
  assert.equal(report.cases.length, 6);
  assert.equal(report.routes.length, 3);
  assert.ok(report.routes.every(route => route.passed));
  assert.ok(harness.requests.length <= 28);
  assert.equal(harness.requests.filter(request => request.url.includes('/agent/r/')).length, 3);
  for (const token of harness.tokens) assert.equal(JSON.stringify(report).includes(token), false);
});

for (const client of ['other', 'chatgpt', 'claude']) {
  test(`refuses to navigate a link attributed to ${client} instead of the synthetic cohort`, async () => {
    const harness = fixture({ client });
    const report = await runShopperOutcomes(harness);
    assert.equal(report.passed, false);
    assert.equal(report.routes.length, 0);
    assert.equal(
      harness.requests.some(request => request.url.includes('/agent/r/')),
      false,
    );
    assert.ok(report.cases.every(item => item.failures.includes('SYNTHETIC_COHORT_REQUIRED')));
  });
}

test('a signed route pointing to a merchant is recorded as failure and never followed', async () => {
  const harness = fixture({ merchantRedirect: true });
  const report = await runShopperOutcomes(harness);
  assert.equal(report.passed, false);
  assert.ok(report.routes.every(route => route.failure === 'SIGNED_ROUTE_ORIGIN'));
  assert.equal(
    harness.requests.some(request => request.url.includes('merchant.invalid')),
    false,
  );
});

test('empty required searches cannot produce a green run or generated navigation', async () => {
  const harness = fixture({ empty: true });
  const report = await runShopperOutcomes(harness);
  assert.equal(report.passed, false);
  assert.equal(report.routes.length, 0);
  assert.equal(report.cases.filter(item => item.status === 'failed').length, 4);
  assert.equal(report.reviewRequired, 2);
});

test('a catalog sentence without the landing token still opens the structured landing', async () => {
  const harness = fixture({ summaryLinks: false });
  const report = await runShopperOutcomes(harness);
  assert.equal(report.passed, true, JSON.stringify(report.cases));
  assert.equal(report.routes.length, 3);
  assert.ok(report.routes.every(route => route.passed));
});

for (const documentStatus of [403, 429]) {
  test(`a 303 to the matching product then document ${documentStatus} is an edge warning, not a failure`, async () => {
    const report = await runShopperOutcomes(fixture({ routeStatus: 303, documentStatus }));
    assert.equal(report.passed, true, JSON.stringify(report.routes));
    assert.equal(report.routes.length, 3);
    assert.ok(report.cases.every(item => item.status === 'passed' && item.failures.length === 0));
    assert.ok(
      report.routes.every(
        route =>
          route.status === 303 &&
          route.targetMatches === true &&
          route.documentStatus === documentStatus &&
          route.passed === false &&
          route.warning === 'EDGE_BLOCKED_FROM_CI' &&
          route.failure === undefined,
      ),
    );
    assert.equal(JSON.stringify(report).includes('"failure":"EDGE_BLOCKED_FROM_CI"'), false);
    const summary = edgeBlockedSummary(report);
    assert.match(summary, /EDGE_BLOCKED_FROM_CI/);
    assert.match(summary, new RegExp(String(documentStatus)));
    assert.equal(summary.includes('http'), false);
  });
}

test('a non-303 route that is then blocked is still a failure', async () => {
  const report = await runShopperOutcomes(fixture({ routeStatus: 302, documentStatus: 403 }));
  assert.equal(report.passed, false);
  assert.ok(report.routes.every(route => route.failure === 'DOCUMENT_NOT_OK' && route.warning === undefined));
});

test('a 303 to the matching product with any other document error still fails', async () => {
  for (const documentStatus of [404, 500]) {
    const report = await runShopperOutcomes(fixture({ routeStatus: 303, documentStatus }));
    assert.equal(report.passed, false);
    assert.ok(
      report.routes.every(route => route.failure === 'DOCUMENT_NOT_OK' && route.warning === undefined),
    );
  }
});

test('a 303 that does not name the product still fails before the document is read', async () => {
  const harness = fixture({ routeStatus: 303, merchantRedirect: true, documentStatus: 403 });
  const report = await runShopperOutcomes(harness);
  assert.equal(report.passed, false);
  assert.ok(report.routes.every(route => route.failure === 'SIGNED_ROUTE_ORIGIN'));
  assert.equal(
    harness.requests.some(request => request.url.includes('/item/')),
    false,
  );
});

test('a storefront timeout keeps a scrubbed message instead of an opaque code', async () => {
  const secret = `https://www.bestprice.gr/agent/r/2157591869/${'A'.repeat(40)}`;
  const error = new Error(`The operation was aborted due to timeout ${secret}`);
  error.name = 'TimeoutError';
  error.cause = { code: 'UND_ERR_CONNECT_TIMEOUT', message: secret };
  const report = await runShopperOutcomes(fixture({ routeThrow: error }));
  assert.equal(report.passed, false);
  assert.ok(
    report.routes.every(route => route.failure === 'STOREFRONT_TIMEOUT' && route.status === undefined),
  );
  const summary = routeProblemSummary(report);
  assert.match(summary, /STOREFRONT_TIMEOUT/);
  assert.match(summary, /aborted due to timeout/);
  assert.equal(summary.includes('bestprice.gr'), false);
  assert.equal(summary.includes('A'.repeat(24)), false);
  for (const route of report.routes) {
    assert.equal(route.error.name, 'TimeoutError');
    assert.equal(route.error.cause, 'UND_ERR_CONNECT_TIMEOUT');
    assert.equal(JSON.stringify(route.error).includes('http'), false);
  }
  const described = describeRouteError(error);
  assert.equal(described.message.includes('[url]'), true);
  assert.equal(described.message.includes('A'.repeat(24)), false);
});

test('a route that does not redirect still fails', async () => {
  const report = await runShopperOutcomes(fixture({ routeStatus: 200, documentStatus: 403 }));
  assert.equal(report.passed, false);
  assert.ok(report.routes.every(route => route.failure === 'SIGNED_ROUTE_NOT_REDIRECT' && !route.warning));
});

test('a 303 to the matching product still passes when the document is readable', async () => {
  const report = await runShopperOutcomes(fixture({ routeStatus: 303 }));
  assert.equal(report.passed, true, JSON.stringify(report.routes));
  assert.ok(report.routes.every(route => route.passed === true && route.warning === undefined));
  assert.equal(edgeBlockedSummary(report), '');
});

test('opaque landings are followed only to the matching grouped product document', async () => {
  const harness = fixture({ opaque: true });
  const report = await runShopperOutcomes(harness);
  assert.equal(report.passed, true, JSON.stringify(report.cases));
  assert.equal(report.routes.length, 3);
  assert.ok(report.routes.every(route => route.passed && route.targetMatches));
  assert.equal(harness.requests.filter(request => request.url.includes('/agent/r/')).length, 3);
  for (const token of harness.tokens) assert.equal(JSON.stringify(report).includes(token), false);
});

test('malformed transport output is retained as failure without payload leakage', async () => {
  const harness = fixture({ malformed: true });
  const report = await runShopperOutcomes(harness);
  assert.equal(report.passed, false);
  assert.equal(report.routes.length, 0);
  assert.equal(JSON.stringify(report).includes('not JSON'), false);
});
