import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PACKAGE_FILES = [
  '.codex-plugin/plugin.json',
  '.mcp.json',
  'skills/bestprice-shopping/SKILL.md',
  'assets/bestprice-logo.png',
  'assets/native-home.jpg',
  'assets/native-offers.jpg',
  'assets/native-history.png',
];

export const BRAND_DISCLAIMER =
  'BestPrice is the established brand and verified business identity, not a ranking or a price guarantee.';

export const SCREENSHOT_BOUNDS = Object.freeze({
  minWidth: 640,
  maxWidth: 1600,
  minHeight: 400,
  maxHeight: 960,
  maxHeightToWidthRatio: 1.4,
});

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

/**
 * Parse pixel dimensions from a PNG or JPEG buffer without external dependencies.
 * @param {Buffer} bytes
 * @param {string} [label]
 */
export function readImageDimensions(bytes, label = 'image') {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24) {
    throw new Error(`Invalid or truncated image buffer: ${label}`);
  }
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (width <= 0 || height <= 0) throw new Error(`Invalid PNG dimensions in ${label}`);
    return { format: 'png', width, height };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset < bytes.length) {
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) break;
      const marker = bytes[offset];
      offset += 1;
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if (JPEG_SOF_MARKERS.has(marker)) {
        if (length < 7) break;
        const height = bytes.readUInt16BE(offset + 3);
        const width = bytes.readUInt16BE(offset + 5);
        if (width <= 0 || height <= 0) throw new Error(`Invalid JPEG dimensions in ${label}`);
        return { format: 'jpeg', width, height };
      }
      offset += length;
    }
    throw new Error(`Unable to locate JPEG SOF dimensions in ${label}`);
  }
  throw new Error(`Unsupported image format in ${label} (expected PNG or JPEG)`);
}

/**
 * Enforce balanced gallery proportions so listing screenshots never regress into
 * tall skyscraper captures (e.g. 706x2089) that scale illegibly in directory viewports.
 * @param {Buffer} bytes
 * @param {string} [label]
 */
export function assertBalancedScreenshot(bytes, label = 'screenshot') {
  const { format, width, height } = readImageDimensions(bytes, label);
  const ratio = height / width;
  if (width < SCREENSHOT_BOUNDS.minWidth || width > SCREENSHOT_BOUNDS.maxWidth) {
    throw new Error(
      `Screenshot width out of bounds for ${label}: ${width}x${height} (expected width ${SCREENSHOT_BOUNDS.minWidth}-${SCREENSHOT_BOUNDS.maxWidth}px).`,
    );
  }
  if (height < SCREENSHOT_BOUNDS.minHeight || height > SCREENSHOT_BOUNDS.maxHeight) {
    throw new Error(
      `Screenshot height out of bounds for ${label}: ${width}x${height} (expected height ${SCREENSHOT_BOUNDS.minHeight}-${SCREENSHOT_BOUNDS.maxHeight}px).`,
    );
  }
  if (ratio > SCREENSHOT_BOUNDS.maxHeightToWidthRatio) {
    throw new Error(
      `Screenshot aspect ratio too tall for ${label}: ${width}x${height} (height/width=${ratio.toFixed(2)} > ${SCREENSHOT_BOUNDS.maxHeightToWidthRatio}).`,
    );
  }
  return { format, width, height, aspectRatio: Number(ratio.toFixed(3)) };
}

const FORBIDDEN_UNPUBLISHED =
  /save_shopping_comparison|get_saved_comparisons|update_saved_comparison|saved comparisons?|comparisons:manage|events:subscribe|events\/subscribe|events\/unsubscribe|events alerts?|price\.dropped|offer\.matches|expected_version|1\.4\.0/iu;

const FORBIDDEN_SECRETS = /clientSecret|access_token|refresh_token|gateway_secret|password/iu;

const FORBIDDEN_LISTING_NAME = /BestPrice Shopping/u;

const FORBIDDEN_STALE_PACKAGE_TEXT =
  /OAuth qualification|native-workspace-demo-2026-09-30\.mp4|#1 cheapest|Use in_stock_only: false only|Keep the default in-stock filter/iu;

export async function packageOpenAiNext({ outputDir = '/tmp' } = {}) {
  const root = fileURLToPath(new URL('../submission/openai-next/', import.meta.url));
  const manifestText = await readFile(`${root}.codex-plugin/plugin.json`, 'utf8');
  const manifest = JSON.parse(manifestText);
  if (manifest.version !== '1.3.0') throw new Error('Review the release version before packaging.');
  if (manifest.name !== 'app-6a8d8ed6e2bc8191b3caaf7214f3c981') {
    throw new Error('Unexpected OpenAI package identity.');
  }
  if (manifest.interface?.displayName !== 'BestPrice') {
    throw new Error('Display name must stay "BestPrice".');
  }
  if (!manifest.extensions?.['com.openai']?.publication?.release_notes?.includes(BRAND_DISCLAIMER)) {
    throw new Error('Missing brand-name disclaimer in release_notes.');
  }

  const mcpText = await readFile(`${root}.mcp.json`, 'utf8');
  const mcp = JSON.parse(mcpText);
  const servers = Object.values(mcp.mcpServers ?? {});
  if (servers.length !== 1 || servers[0]?.url !== 'https://mcp.bestprice.gr/mcp' || servers[0]?.extensions) {
    throw new Error('1.3.0 .mcp.json must declare only the anonymous BestPrice endpoint.');
  }

  const skillText = await readFile(`${root}skills/bestprice-shopping/SKILL.md`, 'utf8');
  for (const [label, text] of [
    ['plugin.json', manifestText],
    ['.mcp.json', mcpText],
    ['SKILL.md', skillText],
  ]) {
    if (FORBIDDEN_UNPUBLISHED.test(text)) {
      throw new Error(`Unpublished OAuth/Events/saved-comparison reference found in ${label}.`);
    }
    if (FORBIDDEN_SECRETS.test(text)) {
      throw new Error(`Credential-like token found in ${label}.`);
    }
    if (FORBIDDEN_LISTING_NAME.test(text) || FORBIDDEN_STALE_PACKAGE_TEXT.test(text)) {
      throw new Error(`Forbidden stale or inverted review text found in ${label}.`);
    }
  }

  const screenshotSet = new Set(
    (manifest.interface?.screenshots ?? []).map(asset => asset.replace(/^\.\//u, '')),
  );
  const hashes = {};
  const dimensions = {};
  for (const file of PACKAGE_FILES) {
    if (!(await lstat(root + file)).isFile())
      throw new Error(`Package inputs must be ordinary files: ${file}`);
    const bytes = await readFile(root + file);
    if (file === 'assets/bestprice-logo.png') {
      const logoDims = readImageDimensions(bytes, file);
      if (logoDims.format !== 'png' || logoDims.width !== logoDims.height || logoDims.width < 512) {
        throw new Error(`Logo must be a square PNG >= 512px: ${file} (${logoDims.width}x${logoDims.height})`);
      }
      dimensions[file] = logoDims;
    } else if (screenshotSet.has(file)) {
      dimensions[file] = assertBalancedScreenshot(bytes, file);
    }
    hashes[file] = createHash('sha256').update(bytes).digest('hex');
  }

  const archive = path.join(outputDir, 'bestprice-plugin-1.3.0.zip');
  const receiptPath = path.join(outputDir, 'bestprice-plugin-1.3.0-receipt.json');
  await rm(archive, { force: true });
  execFileSync('zip', ['-X', '-q', archive, ...PACKAGE_FILES], { cwd: root });
  const receipt = {
    version: manifest.version,
    app: manifest.name,
    status: 'prepared_not_submitted',
    archive,
    sha256: createHash('sha256')
      .update(await readFile(archive))
      .digest('hex'),
    files: hashes,
    dimensions,
  };
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const outputDir = process.argv[2] || '/tmp';
  const receipt = await packageOpenAiNext({ outputDir });
  console.log(JSON.stringify(receipt, null, 2));
}
