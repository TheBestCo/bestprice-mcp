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

  const hashes = {};
  for (const file of PACKAGE_FILES) {
    if (!(await lstat(root + file)).isFile())
      throw new Error(`Package inputs must be ordinary files: ${file}`);
    hashes[file] = createHash('sha256')
      .update(await readFile(root + file))
      .digest('hex');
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
  };
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const outputDir = process.argv[2] || '/tmp';
  const receipt = await packageOpenAiNext({ outputDir });
  console.log(JSON.stringify(receipt, null, 2));
}
