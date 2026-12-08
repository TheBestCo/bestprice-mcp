/** Synthetic shopping checks, not a model benchmark or evidence of commercial adoption. */
import { createHash } from 'node:crypto';
import { classifyBestPriceLanding } from './public-contracts.js';

export const PROBE_CLIENT = 'bestprice-release-canary';
export const PROBE_VERSION = 'shopper-outcomes-v1';
/** The storefront answers 403 to a non-browser user-agent. The product document is a public HTML page. */
export const DOCUMENT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
export const CASES = Object.freeze(
  [
    { id: 'headphone-model', query: 'Sony WH-1000XM5', price_max: 300, required: true },
    { id: 'phone-variant', query: 'Apple iPhone 16 128GB', required: true },
    { id: 'mouse-model', query: 'Logitech MX Master 3S', required: true },
    { id: 'greek-budget', query: 'Θέλω ακουστικά έως 99,99 ευρώ', price_max: 99.99, required: true },
    { id: 'external-ssd', query: 'δίσκος ssd εξωτερικός', price_max: 200, required: false },
    { id: 'exact-part-number', query: 'Logitech MX Master 3S 910-006559', required: false },
  ].map(Object.freeze),
);
const MIRROR = '\nStructured result (JSON):\n';
const ORIGIN = 'https://www.bestprice.gr';
const normalized = text =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
const compact = text => normalized(text).replace(/[^a-z0-9]/gu, '');
const digest = text => createHash('sha256').update(text).digest('hex');
const requireValue = (condition, code) => {
  if (!condition) throw new Error(code);
};

/** Decode only our synthetic response's route. Decoding does NOT authenticate a signature. */
export function inspectSyntheticLink(product, nowSeconds = Math.floor(Date.now() / 1000)) {
  requireValue(typeof product?.bestprice_url === 'string', 'MISSING_PRODUCT_LINK');
  const link = product.bestprice_url;
  requireValue(link.length <= 1200, 'LINK_TOO_LONG');
  const url = new URL(link);
  requireValue(
    url.origin === ORIGIN && !url.username && !url.password && !url.search && !url.hash,
    'LINK_ORIGIN',
  );
  const landing = classifyBestPriceLanding(url);
  if (landing?.kind === 'opaque') {
    const id = /^bp_(\d{10})$/u.exec(product.product_id)?.[1];
    requireValue(id && Number(id) >= 2147483648 && Number(id) <= 4294967295, 'GROUPED_ID_REQUIRED');
    requireValue(id === landing.productId, 'LINK_ID');
    // The product document is proven by the redirect, not by claims inside the token.
    return { url: link, productId: id, path: null, digest: digest(link) };
  }
  const match = /^\/agent\/r\/v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/u.exec(url.pathname);
  requireValue(match, 'LINK_PATH');
  const claims = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(match[1], 'base64url')),
  );
  requireValue(claims.v === 1 && claims.purpose === 'landing' && claims.source === 'mcp', 'LINK_PURPOSE');
  requireValue(
    claims.client === 'bestprice_canary' && claims.tool === 'search_products',
    'SYNTHETIC_COHORT_REQUIRED',
  );
  const id = /^bp_(\d{10})$/u.exec(product.product_id)?.[1];
  requireValue(id && Number(id) >= 2147483648 && Number(id) <= 4294967295, 'GROUPED_ID_REQUIRED');
  requireValue(
    Number.isInteger(claims.cluster_id) && claims.cluster_id + 2147483648 === Number(id),
    'LINK_ID',
  );
  requireValue(typeof claims.product_path === 'string', 'LINK_PRODUCT_PATH');
  requireValue(new RegExp(`^${id}/[a-z0-9-]{1,220}$`, 'u').test(claims.product_path), 'LINK_PRODUCT_PATH');
  requireValue(Number.isInteger(claims.iat) && Number.isInteger(claims.exp), 'LINK_TIME');
  requireValue(claims.iat <= nowSeconds + 60 && claims.exp > nowSeconds, 'LINK_NOT_CURRENT');
  requireValue(claims.exp > claims.iat && claims.exp - claims.iat <= 900, 'LINK_LIFETIME');
  return { url: link, productId: id, path: `/item/${claims.product_path}.html`, digest: digest(link) };
}

/** An exact grouped-product document only. Never follow commercial routes or query actions. */
export function isProductDocument(value, productId) {
  try {
    const url = new URL(value);
    return (
      url.origin === ORIGIN &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      new RegExp(`^/item/${productId}/[a-z0-9-]{1,220}\\.html$`, 'u').test(url.pathname) &&
      /^\d{10}$/u.test(productId) &&
      Number(productId) >= 2147483648 &&
      Number(productId) <= 4294967295
    );
  } catch {
    return false;
  }
}

export function inspectSearchOutcome(testCase, result, nowSeconds) {
  const output = result?.structuredContent;
  requireValue(output && Array.isArray(output.products), 'MISSING_SEARCH_OUTPUT');
  const text = result.content?.find(item => item.type === 'text')?.text;
  requireValue(typeof text === 'string' && text.includes(MIRROR), 'MISSING_RELAYED_SUMMARY');
  const summary = text.slice(0, text.indexOf(MIRROR));
  const failures = [];
  const reviews = [];
  const links = [];
  if (output.total_matches !== output.products.length) failures.push('RESULT_COUNT_MISMATCH');
  if (output.products.length > 3) failures.push('RESULT_LIMIT');
  if (new Set(output.products.map(product => product.product_id)).size !== output.products.length) {
    failures.push('DUPLICATE_PRODUCT_ID');
  }
  if (output.products.length === 0) {
    (testCase.required ? failures : reviews).push('EMPTY_REQUIRES_PAIRED_REPLAY');
  }
  for (const product of output.products) {
    const title = compact(`${product.title} ${product.variant ?? ''}`);
    const words = normalized(`${product.title} ${product.variant ?? ''}`);
    if (testCase.required && /(?:θηκ|καλωδι|ανταλλακ|earpad|replacement|case for|cable for)/u.test(words)) {
      failures.push('ACCESSORY_NOT_REQUESTED_PRODUCT');
    }
    if (testCase.id === 'headphone-model' && !/sony.*wh1000xm5/u.test(title))
      failures.push('WRONG_HEADPHONE_MODEL');
    if (testCase.id === 'mouse-model' && !/logitech.*mxmaster3s/u.test(title))
      failures.push('WRONG_MOUSE_MODEL');
    if (
      testCase.id === 'phone-variant' &&
      (!/appleiphone16128gb/u.test(title) || /iphone16(?:pro|plus|e)/u.test(title))
    ) {
      failures.push('WRONG_PHONE_VARIANT');
    }
    if (testCase.id === 'external-ssd') {
      if (/εσωτερ|internal/u.test(words)) failures.push('EXTERNAL_INTERNAL_CONTRADICTION');
      else if (!/εξωτερ|external|portable/u.test(words)) reviews.push('EXTERNAL_FORM_FACTOR_UNVERIFIED');
    }
    if (testCase.id === 'exact-part-number' && !title.includes('910006559'))
      reviews.push('PART_NUMBER_UNVERIFIED');
    if (
      testCase.price_max != null &&
      (typeof product.price_from !== 'number' ||
        product.price_from < 0 ||
        !Number.isFinite(product.price_from) ||
        product.price_from > testCase.price_max)
    )
      failures.push('BUDGET_NOT_PROVEN');
    requireValue(typeof product.title === 'string' && product.title.length > 0, 'MISSING_PRODUCT_TITLE');
    const link = inspectSyntheticLink(product, nowSeconds);
    links.push(link);
    // The live prose names the product and discloses the catalog price. The signed landing
    // stays in the structured result (and its JSON mirror) and is not repeated in that sentence.
    // A prose landing, when present, must still be the one link and must follow the title.
    const occurrences = summary.split(link.url).length - 1;
    const titleAt = summary.indexOf(product.title);
    if (titleAt < 0) failures.push('SUMMARY_PRODUCT_LINK_PAIRING');
    if (occurrences > 1 || (occurrences === 0 && /https:\/\//u.test(summary))) {
      failures.push('SUMMARY_LINK_MISSING_OR_DUPLICATE');
    } else if (occurrences === 1 && summary.indexOf(link.url) < titleAt) {
      failures.push('SUMMARY_PRODUCT_LINK_PAIRING');
    }
  }
  if (output.products.length && !summary.includes('χωρίς μεταφορικά'))
    failures.push('SHIPPING_DISCLOSURE_MISSING');
  if (output.search_mode === 'broadened_category' && !summary.includes('διευρυμένες')) {
    failures.push('BROADENING_NOT_DISCLOSED');
  }
  // Whitelist the retained fields: signed URLs, decision IDs and session/token IDs never leave memory.
  return {
    id: testCase.id,
    status: failures.length ? 'failed' : reviews.length ? 'needs_review' : 'passed',
    failures: [...new Set(failures)],
    reviews: [...new Set(reviews)],
    returned: output.products.length,
    searchMode: output.search_mode,
    products: output.products.map(product => ({
      id: product.product_id,
      title: product.title,
      variant: product.variant,
      priceFrom: product.price_from,
    })),
    suggestionCount: Array.isArray(output.suggested_queries) ? output.suggested_queries.length : 0,
    summaryDigest: digest(summary),
    links,
  };
}
