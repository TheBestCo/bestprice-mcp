/** Public result checks. Diagnostics only: not a substitute for independent shopper qualification. */
import { isDeepStrictEqual } from 'node:util';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';

export const PUBLIC_TOOLS = Object.freeze([
  'compare_offers',
  'get_price_history',
  'get_shopping_decision',
  'search_products',
]);
const REVIEWED_RESEARCH_TOOLS = new Set([...PUBLIC_TOOLS, 'check_deal', 'optimize_basket']);
const MIRROR = '\nStructured result (JSON):\n';
const COMPACT_MIRROR =
  '\n\nStructured result (compact JSON; structuredContent carries the complete result, including evidence):\n';
export class IntegrityError extends Error {
  constructor(code) {
    super(code);
    this.name = 'IntegrityError';
    this.code = code;
  }
}
const check = (condition, code) => {
  if (!condition) throw new IntegrityError(code);
};
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const LEGACY_LANDING = /^\/agent\/r\/v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u;
const OPAQUE_LANDING = /^\/agent\/r\/(\d{10})\/([A-Za-z0-9_-]{1,128})$/u;
const LANDING_FIXED_BYTES = 43;
const LANDING_TAG_BYTES = 16;
const LANDING_CLIENT_SLUG = /^[a-z0-9][a-z0-9_-]{0,31}$/u;

function groupedProductId(value) {
  if (!/^\d{10}$/u.test(value)) return false;
  const id = Number(value);
  return id >= 2147483648 && id <= 4294967295;
}

/**
 * v2 landing token from agent-commerce landing-link.js:
 * format byte 2, tool index 0-4, 16-byte jti, 16-byte sid, iat, lifetime,
 * one client-length byte, that many ASCII slug bytes, then a 16-byte tag.
 * A 5-character client is 64 bytes / 86 characters. `bestprice_canary` is
 * 16 characters, 75 bytes / 100 characters. The base64 prefix is not stable:
 * it also depends on the random jti.
 */
function canonicalOpaqueToken(token) {
  if (!/^[A-Za-z0-9_-]{1,128}$/u.test(token)) return false;
  const bytes = Buffer.from(token, 'base64url');
  if (bytes.toString('base64url') !== token || bytes[0] !== 2) return false;
  const clientLength = bytes[LANDING_FIXED_BYTES - 1];
  if (bytes.length !== LANDING_FIXED_BYTES + clientLength + LANDING_TAG_BYTES) return false;
  if (bytes[1] > 4) return false;
  const client = bytes.subarray(LANDING_FIXED_BYTES, LANDING_FIXED_BYTES + clientLength).toString('ascii');
  return LANDING_CLIENT_SLUG.test(client);
}

/**
 * Reviewed BestPrice product landings only.
 * `legacy` is v1.<claims>.<signature>. `opaque` is the v2 /agent/r/<grouped id>/<token>.
 * Returns null for every other https URL, including query strings and non-www hosts.
 */
export function classifyBestPriceLanding(value) {
  const url = value instanceof URL ? value : new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'www.bestprice.gr' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    url.search
  ) {
    return null;
  }
  if (LEGACY_LANDING.test(url.pathname)) return { kind: 'legacy' };
  const match = OPAQUE_LANDING.exec(url.pathname);
  if (match && groupedProductId(match[1]) && canonicalOpaqueToken(match[2])) {
    return { kind: 'opaque', productId: match[1] };
  }
  return null;
}

/** Merchant terms are not BestPrice landings and cannot use a first-party host. */
function isExternalPolicyUrl(url) {
  if (url.href.length > 2048) return false;
  const host = url.hostname.toLowerCase();
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/u.test(host)) return false;
  if (host.split('.').some(label => label === 'bestprice' || label === 'pstatic')) return false;
  return !/(?:^|\.)(?:bestprice\.gr|pstatic\.gr)$/u.test(host);
}

export function cents(value) {
  check(typeof value === 'number' && Number.isFinite(value) && value >= 0, 'INVALID_MONEY');
  const scaled = value * 100;
  const rounded = Math.round(scaled);
  check(Number.isSafeInteger(rounded) && Math.abs(scaled - rounded) < 1e-6, 'INVALID_CENT_PRECISION');
  return rounded;
}

function compactDecisionMirror(output) {
  const { evidence, shopping_context: context, ...actionable } = output;
  check(record(evidence) && record(context), 'INVALID_COMPACT_TEXT_MIRROR');
  check(
    Array.isArray(evidence.sources) &&
      Array.isArray(evidence.claims) &&
      Array.isArray(context.products) &&
      Array.isArray(context.market) &&
      context.products.every(product => Array.isArray(product.attributes)),
    'INVALID_COMPACT_TEXT_MIRROR',
  );
  return {
    ...actionable,
    shopping_context: {
      version: context.version,
      products: context.products.map(({ product_id, family, attributes }) => ({
        product_id,
        family,
        attributes: attributes.map(({ key, unit, status, value }) => ({ key, unit, status, value })),
      })),
      market_product_count: context.market.length,
    },
    evidence: {
      scope: evidence.scope,
      ...(evidence.detail ? { detail: evidence.detail } : {}),
      source_count: evidence.sources.length,
      claim_count: evidence.claims.length,
      ...(evidence.detail
        ? {
            omitted_source_count: evidence.omitted_source_count,
            omitted_claim_count: evidence.omitted_claim_count,
          }
        : {}),
      in_structured_content: true,
    },
  };
}

export function verifyMirror(result, toolName) {
  check(record(result?.structuredContent), 'MISSING_STRUCTURED_OUTPUT');
  const texts = (result.content ?? []).filter(item => item.type === 'text');
  check(texts.length === 1 && typeof texts[0].text === 'string', 'AMBIGUOUS_TEXT_MIRROR');
  const text = texts[0].text;
  const compactIndex = text.indexOf(COMPACT_MIRROR);
  const compact = compactIndex >= 0;
  check(!compact || toolName === 'get_shopping_decision', 'UNEXPECTED_COMPACT_TEXT_MIRROR');
  const index = compact ? compactIndex : text.indexOf(MIRROR);
  const raw = index < 0 ? text : text.slice(index + (compact ? COMPACT_MIRROR.length : MIRROR.length));
  let mirror;
  try {
    mirror = JSON.parse(raw);
  } catch {
    throw new IntegrityError('INVALID_TEXT_MIRROR');
  }
  const expected = compact ? compactDecisionMirror(result.structuredContent) : result.structuredContent;
  check(isDeepStrictEqual(mirror, expected), 'TEXT_MIRROR_MISMATCH');
}

export function verifyPublicLinks(output) {
  const seen = new Set();
  const visit = (value, parentKey = '') => {
    if (!value || typeof value !== 'object') return;
    check(!seen.has(value), 'CYCLIC_OUTPUT');
    seen.add(value);
    for (const [key, child] of Object.entries(value)) {
      if (typeof child === 'string' && /url$/iu.test(key)) {
        let url;
        try {
          url = new URL(child);
        } catch {
          throw new IntegrityError('INVALID_PUBLIC_URL');
        }
        check(
          url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash,
          'UNSAFE_PUBLIC_URL',
        );
        const allowed =
          (key === 'bestprice_url' && classifyBestPriceLanding(url) !== null) ||
          (key === 'image_url' && url.hostname === 'abpcdn.pstatic.gr') ||
          (key === 'merchant_logo_url' &&
            url.hostname === 'orig-bpcdn.pstatic.gr' &&
            !url.search &&
            /^\/bpmerchants\/[0-9]+\.svg$/u.test(url.pathname)) ||
          (key === 'merchant_logo_raster_url' &&
            url.hostname === 'orig-bpcdn.pstatic.gr' &&
            !url.search &&
            /^\/bpmerchants\/logo_[0-9]+\.png$/u.test(url.pathname)) ||
          (parentKey === 'return_policy' && key === 'url' && isExternalPolicyUrl(url));
        check(allowed, 'UNAPPROVED_PUBLIC_URL');
      } else visit(child, key);
    }
    seen.delete(value);
  };
  visit(output);
}

export function verifyOfferMoney(offer) {
  const item = cents(offer.item_price);
  if (offer.shipping_status === 'unknown') {
    check(offer.shipping_price === null && offer.total_price === null, 'UNKNOWN_SHIPPING_BECAME_MONEY');
  } else {
    check(['known', 'estimated'].includes(offer.shipping_status), 'INVALID_SHIPPING_STATUS');
    check(item + cents(offer.shipping_price) === cents(offer.total_price), 'DELIVERED_TOTAL_MISMATCH');
  }
}

/** Compile the live published schemas. Never replace them with weaker hand-written schemas. */
export function createToolVerifier(tools) {
  check(Array.isArray(tools), 'MISSING_TOOL_INVENTORY');
  const names = tools.map(tool => tool.name);
  check(
    new Set(names).size === names.length &&
      PUBLIC_TOOLS.every(name => names.includes(name)) &&
      names.every(name => REVIEWED_RESEARCH_TOOLS.has(name)),
    'TOOL_INVENTORY_DRIFT',
  );
  const validators = new Map();
  for (const tool of tools) {
    check(record(tool.inputSchema) && record(tool.outputSchema), 'MISSING_TOOL_SCHEMA');
    check(
      tool.annotations?.readOnlyHint === true && tool.annotations?.destructiveHint === false,
      'UNSAFE_TOOL_ANNOTATIONS',
    );
    // Separate compilers prevent one schema's $id from shadowing another tool's schema.
    validators.set(tool.name, {
      input: new AjvJsonSchemaValidator().getValidator(tool.inputSchema),
      output: new AjvJsonSchemaValidator().getValidator(tool.outputSchema),
    });
  }
  return {
    input(name, args) {
      check(validators.has(name), 'UNKNOWN_TOOL');
      check(validators.get(name).input(args).valid, 'INPUT_SCHEMA_INVALID');
    },
    output(name, args, result) {
      this.input(name, args);
      check(result?.isError !== true, 'TOOL_RETURNED_ERROR');
      verifyMirror(result, name);
      const value = result.structuredContent;
      check(validators.get(name).output(value).valid, 'OUTPUT_SCHEMA_INVALID');
      check(!Object.hasOwn(value, 'error'), 'ERROR_ENVELOPE_AS_SUCCESS');
      check(value.currency === 'EUR' && value.locale === 'el-GR', 'MARKET_DRIFT');
      check(!Object.hasOwn(value, 'request_id'), 'INTERNAL_IDENTIFIER_EXPOSED');
      verifyPublicLinks(value);
      if (name === 'search_products') {
        check(
          Array.isArray(value.products) &&
            value.products.length > 0 &&
            value.products.length <= (args.limit ?? 8),
          'SEARCH_RESULT_BOUND',
        );
        check(
          new Set(value.products.map(product => product.product_id)).size === value.products.length,
          'DUPLICATE_PRODUCT_ID',
        );
        for (const product of value.products) {
          if (product.price_from !== null) {
            const price = cents(product.price_from);
            check(args.price_max == null || price <= cents(args.price_max), 'HARD_MAX_PRICE_BREACH');
            check(args.price_min == null || price >= cents(args.price_min), 'HARD_MIN_PRICE_BREACH');
          }
        }
      } else if (name === 'compare_offers') {
        check(value.product?.product_id === args.product_id, 'OFFER_PRODUCT_MISMATCH');
        check(value.postal_code === (args.postal_code ?? null), 'OFFER_POSTCODE_MISMATCH');
        check(
          Array.isArray(value.offers) && value.offers.length > 0 && value.offers.length <= (args.limit ?? 10),
          'OFFER_RESULT_BOUND',
        );
        check(
          new Set(value.offers.map(offer => offer.offer_id)).size === value.offers.length,
          'DUPLICATE_OFFER_ID',
        );
        for (const offer of value.offers) verifyOfferMoney(offer);
      } else if (name === 'get_price_history') {
        check(value.product_id === args.product_id, 'HISTORY_PRODUCT_MISMATCH');
        check(value.period_days === (args.period_days ?? 180), 'HISTORY_WINDOW_MISMATCH');
        check(value.methodology_id === 'bestprice_daily_min_v1', 'HISTORY_METHODOLOGY_DRIFT');
      } else if (name === 'get_shopping_decision') {
        check(value.outcome === 'recommendation', 'NO_RECOMMENDATION');
        check(
          value.products?.some(product => product.product_id === value.recommended_product_id),
          'RECOMMENDED_PRODUCT_MISSING',
        );
        check(
          value.evidence?.claims?.length > 0 && value.price_verdict?.predicts_future_price === false,
          'DECISION_EVIDENCE_MISSING',
        );
      }
      return value;
    },
  };
}
