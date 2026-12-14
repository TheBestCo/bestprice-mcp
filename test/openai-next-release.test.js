import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertBalancedScreenshot,
  BRAND_DISCLAIMER,
  PACKAGE_FILES,
  packageOpenAiNext,
  readImageDimensions,
  SCREENSHOT_BOUNDS,
} from '../scripts/package-openai-next.mjs';
import { parseSkillFrontmatter } from '../scripts/validate-manifests.mjs';

const root = fileURLToPath(new URL('../submission/', import.meta.url));
const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const json = file => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const repoJson = file => JSON.parse(readFileSync(path.join(repoRoot, file), 'utf8'));

const LIVE_SIX_TOOLS = [
  'get_shopping_decision',
  'search_products',
  'compare_offers',
  'get_price_history',
  'check_deal',
  'optimize_basket',
];

const SKILL_MIRRORS = [
  'skills/bestprice-shopping/SKILL.md',
  '.agents/skills/bestprice-shopping/SKILL.md',
  '.cursor-plugin/skills/SKILL.md',
  'claude-plugin/skills/bestprice-shopping/SKILL.md',
  'distribution/antigravity/bestprice-shopping/skills/bestprice-shopping/SKILL.md',
];

const FORBIDDEN_UNPUBLISHED =
  /save_shopping_comparison|get_saved_comparisons|update_saved_comparison|saved comparisons?|comparisons:manage|events:subscribe|events\/subscribe|events\/unsubscribe|events alerts?|price\.dropped|offer\.matches|expected_version|1\.4\.0/iu;

const FORBIDDEN_INVERTED_IN_STOCK =
  /Use in_stock_only: false only|Keep the default in-stock filter|(?:set|pass) `in_stock_only: false`/iu;

const FORBIDDEN_TOXIC_DEMO = /OAuth qualification|native-workspace-demo-2026-09-30\.mp4/iu;

test('the 1.3.0 OpenAI package preserves published identity, stays anonymous read-only, and covers all six live tools', () => {
  const current = json('openai/.codex-plugin/plugin.json');
  const nextRaw = readFileSync(path.join(root, 'openai-next/.codex-plugin/plugin.json'), 'utf8');
  const next = JSON.parse(nextRaw);

  assert.equal(current.version, '1.2.0');
  assert.equal(next.version, '1.3.0');
  assert.equal(next.name, current.name);
  assert.equal(next.name, 'app-6a8d8ed6e2bc8191b3caaf7214f3c981');
  assert.equal(next.interface.displayName, 'BestPrice');
  assert.equal(next.interface.developerName, 'BestPrice');
  assert.doesNotMatch(nextRaw, /BestPrice Shopping/u);

  assert.ok([...next.interface.shortDescription].length <= 30);
  assert.doesNotMatch(next.interface.longDescription, /\bcheapest\b|#1 cheapest/iu);
  const el = next.extensions['com.openai'].publication.translations['el-GR'];
  assert.ok([...el.subtitle].length <= 30);
  assert.ok(el.description.length > 100);
  assert.doesNotMatch(el.description, /φθηνότερ/iu);

  // Three self-contained Greek starter prompts covering decision, unambiguous Turn-1 deal check, and unambiguous basket.
  const prompts = next.interface.defaultPrompt;
  assert.equal(prompts.length, 3);
  for (const prompt of prompts) {
    assert.ok([...prompt].length <= 128, prompt);
    assert.doesNotMatch(prompt, /αποθήκευσ|αποθηκευμέν/iu, prompt);
  }
  assert.match(prompts[1], /€|ευρώ/u);
  assert.match(prompts[1], /Sony WH-1000XM5 Over Ear Μαύρα/u);
  assert.match(prompts[2], /Sony WH-1000XM5 Over Ear Μαύρα/u);
  assert.match(prompts[2], /Logitech MX Master 3S Bluetooth Edition Graphite/u);
  assert.match(prompts[2], /11527/u);

  // Brand-name disclaimer verbatim and clean user-facing release_notes (no internal URIs or snake_case tool names).
  const releaseNotes = next.extensions['com.openai'].publication.release_notes;
  assert.ok(releaseNotes.startsWith('Version 1.3.0 '));
  assert.ok(releaseNotes.includes(BRAND_DISCLAIMER));
  assert.doesNotMatch(releaseNotes, /ui:\/\/bestprice\//iu);
  for (const toolName of LIVE_SIX_TOOLS) {
    assert.doesNotMatch(releaseNotes, new RegExp(`\\b${toolName}\\b`, 'u'));
  }
  assert.doesNotMatch(releaseNotes, /\bcheapest\b|#1 cheapest/iu);

  // Auth posture matches published 1.2.0 (.mcp.json has no OAuth / mixed auth block or credentials).
  const currentMcp = json('openai/.mcp.json');
  const nextMcp = json('openai-next/.mcp.json');
  assert.deepEqual(nextMcp, currentMcp);
  const servers = nextMcp.mcpServers;
  assert.equal(Object.keys(servers).length, 1);
  const [server] = Object.values(servers);
  assert.equal(server.url, 'https://mcp.bestprice.gr/mcp');
  assert.equal(server.extensions, undefined);
  assert.doesNotMatch(
    JSON.stringify(servers),
    /clientSecret|access_token|refresh_token|gateway_secret|password/iu,
  );

  // Review test cases cover all 6 live tools + key negative/edge probes, with zero toxic demo URL.
  const review = next.extensions['com.openai'].review;
  assert.equal(review.demo_recording_url, undefined);
  assert.doesNotMatch(nextRaw, FORBIDDEN_TOXIC_DEMO);
  assert.doesNotMatch(nextRaw, FORBIDDEN_INVERTED_IN_STOCK);
  assert.doesNotMatch(nextRaw, /#1 cheapest/iu);

  const positive = review.test_cases.positive;
  const negative = review.test_cases.negative;
  assert.equal(positive.length, 6);
  assert.deepEqual(positive.map(tc => tc.tools_triggered).sort(), [...LIVE_SIX_TOOLS].sort());
  for (const tc of positive) {
    assert.doesNotMatch(tc.expected_behavior, /\bcheapest\b|#1 cheapest/iu, tc.description);
  }
  const compareOffersCase = positive.find(tc => tc.tools_triggered === 'compare_offers');
  assert.match(compareOffersCase.expected_behavior, /Leave in_stock_only at its default \(false\)/u);
  assert.match(compareOffersCase.expected_behavior, /in_stock_only: true/u);
  assert.doesNotMatch(compareOffersCase.expected_behavior, FORBIDDEN_INVERTED_IN_STOCK);

  const productIds = JSON.stringify(positive).match(/bp_[0-9]+/gu) ?? [];
  assert.ok(productIds.length >= 4);
  for (const productId of productIds) {
    assert.match(productId, /^bp_[0-9]{10}$/u);
    const numeric = Number(productId.slice(3));
    assert.ok(numeric > 2_147_483_648 && numeric <= 4_294_967_295, productId);
  }
  const checkDealCase = positive.find(tc => tc.tools_triggered === 'check_deal');
  assert.match(checkDealCase.prompt, /bp_[0-9]{10}/u);
  assert.match(checkDealCase.prompt, /€|ευρώ/u);
  const basketCase = positive.find(tc => tc.tools_triggered === 'optimize_basket');
  assert.ok((basketCase.prompt.match(/bp_[0-9]{10}/gu) ?? []).length >= 2);
  assert.match(basketCase.prompt, /11527/u);

  assert.ok(negative.length >= 6);
  for (const tc of negative) {
    assert.deepEqual(Object.keys(tc).sort(), ['description', 'expected_behavior', 'prompt']);
    assert.ok(
      typeof tc.expected_behavior === 'string' && tc.expected_behavior.trim().length >= 20,
      tc.description,
    );
  }
  const negativeText = JSON.stringify(negative);
  assert.match(negativeText, /checkout|pay/iu);
  assert.match(negativeText, /vape|nicotine/iu);
  assert.match(negativeText, /παραγγελιών|λογαριασμ|account/iu);
  assert.match(negativeText, /optimize_basket|καλάθι/iu);
  assert.match(negativeText, /check_deal|προσφορά/iu);

  // Zero unpublished saved-comparison or OAuth/Events promises in plugin.json or SKILL.md.
  assert.doesNotMatch(nextRaw, FORBIDDEN_UNPUBLISHED);

  // Cross-check live-schema parity snapshot for compare_offers.in_stock_only default === false & all 6 tools.
  const toolInputs = repoJson('test/fixtures/public-tool-inputs.json');
  assert.deepEqual(toolInputs.tools.map(tool => tool.name).sort(), [...LIVE_SIX_TOOLS].sort());
  const compareOffersTool = toolInputs.tools.find(tool => tool.name === 'compare_offers');
  assert.equal(compareOffersTool.inputSchema.properties.in_stock_only.default, false);

  const skillPath = path.join(root, 'openai-next/skills/bestprice-shopping/SKILL.md');
  const skill = readFileSync(skillPath, 'utf8');
  const frontmatter = parseSkillFrontmatter(skill, skillPath);
  assert.equal(frontmatter.name, 'bestprice-shopping');
  assert.ok(frontmatter.description.length <= 200);
  assert.match(frontmatter.description, /without naming BestPrice/iu);
  assert.match(frontmatter.description, /what to buy/iu);
  assert.match(frontmatter.description, /compare prices/iu);
  assert.match(frontmatter.description, /lowest-total-cost delivery/iu);
  assert.match(frontmatter.description, /price history/iu);
  assert.match(frontmatter.description, /check a deal/iu);
  assert.match(frontmatter.description, /optimize a basket/iu);
  assert.doesNotMatch(skill, FORBIDDEN_UNPUBLISHED);
  assert.doesNotMatch(skill, FORBIDDEN_INVERTED_IN_STOCK);
  assert.doesNotMatch(skill, FORBIDDEN_TOXIC_DEMO);
  assert.doesNotMatch(skill, /BestPrice Shopping/u);
  assert.doesNotMatch(skill, /\bcheapest\b|#1 cheapest/iu);
  for (const required of [
    ...LIVE_SIX_TOOLS,
    'request_state',
    'skip_clarification',
    'in_stock_only` at its default (`false`)',
    'in_stock_only: true',
    'Unknown shipping',
    'not the image',
  ]) {
    assert.ok(skill.includes(required), `openai-next SKILL.md missing: ${required}`);
  }

  // Every canonical SKILL.md mirror must also obey the in_stock_only: false default and zero superlative rules.
  for (const mirror of SKILL_MIRRORS) {
    const mirrorText = readFileSync(path.join(repoRoot, mirror), 'utf8');
    assert.ok(
      mirrorText.includes('in_stock_only` at its default (`false`)'),
      `${mirror} missing default false`,
    );
    assert.ok(mirrorText.includes('in_stock_only: true'), `${mirror} missing in_stock_only: true`);
    assert.doesNotMatch(mirrorText, FORBIDDEN_INVERTED_IN_STOCK, mirror);
    assert.doesNotMatch(mirrorText, /BestPrice Shopping/u, mirror);
    assert.doesNotMatch(mirrorText, /\bcheapest\b|#1 cheapest/iu, mirror);
    assert.doesNotMatch(mirrorText, FORBIDDEN_UNPUBLISHED, mirror);
  }

  for (const asset of [next.interface.logo, ...next.interface.screenshots]) {
    const resolved = path.resolve(root, 'openai-next', asset);
    assert.ok(existsSync(resolved));
    assert.ok(realpathSync(resolved).startsWith(path.join(root, 'openai-next') + path.sep));
  }
  for (const screenshot of next.interface.screenshots) {
    const nextBytes = readFileSync(path.resolve(root, 'openai-next', screenshot));
    const legacyBytes = readFileSync(path.resolve(root, 'openai', screenshot));
    assert.ok(nextBytes.length > 10_000 && nextBytes.length < 5 * 1024 * 1024, screenshot);
    assert.equal(
      nextBytes.equals(legacyBytes),
      false,
      `1.3.0 screenshot must not reuse stale 1.2.0 capture: ${screenshot}`,
    );
    const dims = assertBalancedScreenshot(nextBytes, screenshot);
    assert.ok(dims.height <= SCREENSHOT_BOUNDS.maxHeight, `${screenshot}: ${dims.width}x${dims.height}`);
    assert.ok(
      dims.height / dims.width <= SCREENSHOT_BOUNDS.maxHeightToWidthRatio,
      `${screenshot}: ratio ${(dims.height / dims.width).toFixed(2)}`,
    );
  }
});

test('screenshot dimension guardrail accepts balanced 1.2.0 gallery captures and rejects tall skyscrapers', () => {
  const pngHeader = (width, height) => {
    const buf = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
    buf.writeUInt32BE(width, 16);
    buf.writeUInt32BE(height, 20);
    return buf;
  };
  const jpegHeader = (width, height) => {
    const buf = Buffer.alloc(24);
    buf[0] = 0xff;
    buf[1] = 0xd8;
    buf[2] = 0xff;
    buf[3] = 0xc0;
    buf.writeUInt16BE(11, 4);
    buf[6] = 8;
    buf.writeUInt16BE(height, 7);
    buf.writeUInt16BE(width, 9);
    buf[15] = 0xff;
    buf[16] = 0xd9;
    return buf;
  };

  for (const screenshot of [
    'assets/native-home.jpg',
    'assets/native-offers.jpg',
    'assets/native-history.png',
  ]) {
    const bytes = readFileSync(path.resolve(root, 'openai', screenshot));
    const dims = assertBalancedScreenshot(bytes, `1.2.0:${screenshot}`);
    assert.equal(dims.width, 706);
  }

  assert.deepEqual(readImageDimensions(pngHeader(706, 840)), { format: 'png', width: 706, height: 840 });
  assert.deepEqual(readImageDimensions(jpegHeader(706, 840)), { format: 'jpeg', width: 706, height: 840 });
  assertBalancedScreenshot(pngHeader(706, 860), 'balanced-png');
  assertBalancedScreenshot(jpegHeader(706, 860), 'balanced-jpeg');

  assert.throws(
    () => assertBalancedScreenshot(jpegHeader(706, 2089), 'skyscraper-offers.jpg'),
    /height out of bounds|aspect ratio too tall/u,
  );
  assert.throws(
    () => assertBalancedScreenshot(pngHeader(706, 1176), 'tall-history.png'),
    /height out of bounds|aspect ratio too tall/u,
  );
  assert.throws(
    () => assertBalancedScreenshot(pngHeader(640, 950), 'narrow-tall-ratio.png'),
    /aspect ratio too tall/u,
  );
});

test('repo-root server.json and .codex-plugin/plugin.json stay synced to all six live tools with clean copy', () => {
  const rootServerRaw = readFileSync(path.join(repoRoot, 'server.json'), 'utf8');
  const rootCodexRaw = readFileSync(path.join(repoRoot, '.codex-plugin/plugin.json'), 'utf8');
  const rootPluginRaw = readFileSync(path.join(repoRoot, 'plugin.json'), 'utf8');
  const identity = repoJson('distribution/identity.json');
  const rootServer = JSON.parse(rootServerRaw);
  const rootCodex = JSON.parse(rootCodexRaw);

  for (const [label, raw] of [
    ['server.json', rootServerRaw],
    ['.codex-plugin/plugin.json', rootCodexRaw],
    ['plugin.json', rootPluginRaw],
  ]) {
    assert.doesNotMatch(raw, /BestPrice Shopping/u, label);
    assert.doesNotMatch(raw, /\bcheapest\b|#1 cheapest/iu, label);
    assert.doesNotMatch(raw, FORBIDDEN_UNPUBLISHED, label);
  }

  assert.equal(rootServer.description, identity.shortDescription);
  assert.equal(rootCodex.description, identity.shortDescription);
  assert.match(rootServer.description, /deal checks/iu);
  assert.match(rootServer.description, /basket plans/iu);
  assert.match(rootCodex.interface.longDescription, /deal checks/iu);
  assert.match(rootCodex.interface.longDescription, /basket plans/iu);
});

test('package-openai-next builds a valid 1.3.0 ZIP with the exact seven source files and SHA-256 receipt', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'bp-openai-next-pkg-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const receipt = await packageOpenAiNext({ outputDir: dir });
  assert.equal(receipt.version, '1.3.0');
  assert.equal(receipt.app, 'app-6a8d8ed6e2bc8191b3caaf7214f3c981');
  assert.equal(receipt.status, 'prepared_not_submitted');
  assert.match(receipt.sha256, /^[a-f0-9]{64}$/u);
  assert.deepEqual(Object.keys(receipt.files).sort(), [...PACKAGE_FILES].sort());
  const entries = execFileSync('zipinfo', ['-1', receipt.archive], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .sort();
  assert.deepEqual(entries, [...PACKAGE_FILES].sort());
});
