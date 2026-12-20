/**
 * Consistency checks across every client manifest and public document in this repository.
 *
 * Two version axes exist on purpose: `server.json` carries the hosted server's version, while
 * `package.json` and every plugin or extension manifest carry this package's version.
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const readJson = path => JSON.parse(read(path));

const ENDPOINT = 'https://mcp.bestprice.gr/mcp';
const HOMEPAGE = 'https://www.bestprice.gr/mcp';
const REPOSITORY = 'https://github.com/TheBestCo/bestprice-mcp';
const SERVER_NAME = 'bestprice-shopping';
const EXPECTED_TOOLS = [
  'get_shopping_decision',
  'search_products',
  'compare_offers',
  'get_price_history',
  'optimize_basket',
  'check_deal',
];
const SEMVER = /^\d+\.\d+\.\d+$/u;

const pkg = readJson('package.json');
const agentPlugin = readJson('plugin.json');
const claudePlugin = readJson('.claude-plugin/plugin.json');
const agentMcp = readJson('mcp.json');
const claudeMcp = readJson('.mcp.json');
const codexPlugin = readJson('.codex-plugin/plugin.json');
const cursorPlugin = readJson('.cursor-plugin/plugin.json');
const geminiExtension = readJson('gemini-extension.json');
const qwenExtension = readJson('qwen-extension.json');
const registry = readJson('server.json');
const lobeHub = readJson('lhm.plugin.json');
const openCode = readJson('opencode.json');
const copilotMarketplace = readJson('.github/plugin/marketplace.json');
const claudeMarketplace = readJson('.claude-plugin/marketplace.json');
const cases = readJson('test/fixtures/test-cases.json');

const CHATGPT_DIRECTORY = 'https://chatgpt.com/plugins/plugin_asdk_app_6ad82ceb86108191ac9cd6b08197aabd';
const readme = read('README.md');
const providerSetup = read('docs/provider-setup.md');
const connect = read('docs/connect.md');
const providerSetupCompat = read('PROVIDER_SETUP.md');
const canonicalSkill = read('skills/bestprice-shopping/SKILL.md');
const security = read('SECURITY.md');
const contributing = read('CONTRIBUTING.md');
const changelog = read('CHANGELOG.md');

describe('OpenAI review package', () => {
  it('declares review and publication in the importer namespace while preserving the assigned identity', () => {
    const release = readJson('submission/openai/.codex-plugin/plugin.json');
    assert.equal(release.name, 'app-6a8d8ed6e2bc8191b3caaf7214f3c981');
    assert.equal(release.interface.displayName, 'BestPrice');
    assert.equal(release.review, undefined, 'root review fields are not imported');
    assert.equal(release.publication, undefined, 'root publication fields are not imported');
    const openai = release.extensions['com.openai'];
    assert.equal(openai.review.test_cases.positive.length, 5);
    assert.equal(openai.review.test_cases.negative.length, 3);
    assert.ok(openai.review.demo_recording_url.startsWith(`${REPOSITORY}/`));
    assert.ok(openai.publication.release_notes.startsWith(`Version ${release.version} `));
    assert.deepEqual(openai.publication.countries, ['GR']);
    assert.ok(openai.publication.translations['el-GR'].description.includes('ειδοποιήσεις'));
    assert.notEqual(
      read('submission/openai/skills/bestprice-shopping/SKILL.md'),
      canonicalSkill,
      'submission/openai is a frozen review archive, not a live client skill',
    );
    for (const key of ['apps', 'hooks']) assert.equal(key in release, false, key);
  });
});

describe('package identity', () => {
  it('names the package after the repository with corporate authorship and a license', () => {
    assert.equal(pkg.name, 'bestprice-mcp');
    assert.equal(pkg.license, 'Apache-2.0');
    assert.equal(pkg.author.name, 'BestPrice');
    assert.equal(pkg.repository.url, `git+${REPOSITORY}.git`);
    assert.equal(pkg.homepage, HOMEPAGE);
    assert.match(pkg.engines.node, /^>=20/u);
    assert.match(pkg.version, SEMVER);
  });

  it('keeps every package manifest on the package version', () => {
    const versions = {
      'plugin.json': agentPlugin.version,
      '.claude-plugin/plugin.json': claudePlugin.version,
      'claude-plugin/.claude-plugin/plugin.json': readJson('claude-plugin/.claude-plugin/plugin.json')
        .version,
      '.codex-plugin/plugin.json': codexPlugin.version,
      '.cursor-plugin/plugin.json': cursorPlugin.version,
      'gemini-extension.json': geminiExtension.version,
      'qwen-extension.json': qwenExtension.version,
      '.github/plugin/marketplace.json': copilotMarketplace.metadata.version,
      '.claude-plugin/marketplace.json': claudeMarketplace.plugins[0].version,
      'distribution/antigravity/bestprice-shopping/plugin.json': readJson(
        'distribution/antigravity/bestprice-shopping/plugin.json',
      ).version,
    };
    for (const [file, version] of Object.entries(versions)) assert.equal(version, pkg.version, file);
  });

  it('shares one description and one server name across the plugin manifests', () => {
    const identity = readJson('distribution/identity.json');
    const description = agentPlugin.description;
    assert.equal(description, identity.shortDescription);
    assert.ok(description.length < 100 && description.startsWith('Read-only'));
    assert.equal(identity.longDescription.length > description.length, true);
    assert.deepEqual(identity.tools, EXPECTED_TOOLS);
    assert.equal(identity.endpoint, ENDPOINT);
    assert.equal(identity.license, 'Apache-2.0');
    assert.equal(identity.privacy, 'https://www.bestprice.gr/policies/privacy');
    assert.equal(identity.support, 'https://www.bestprice.gr/contact');
    // Anthropic approved this sentence at 2.9.0 (1bcb065) and refused the 2.10.0
    // rewording as "Text changed in a plugin with commands". The directory listing
    // keeps that sentence; other catalogs keep the shared short description.
    const approvedClaudeDescription =
      'Read-only shopping decisions, product search, offers, and price history for Greece.';
    assert.equal(claudePlugin.description, approvedClaudeDescription);
    assert.equal(claudePlugin.name, SERVER_NAME);
    assert.equal(claudeMarketplace.plugins[0].description, approvedClaudeDescription);
    for (const manifest of [codexPlugin, cursorPlugin, qwenExtension]) {
      assert.equal(manifest.description, description);
      assert.equal(manifest.name, SERVER_NAME);
    }
    // Gemini CLI has no display-name field. The gallery card title is `name`,
    // which allows letters, so the card can read BestPrice while the MCP server
    // id stays bestprice-shopping.
    assert.equal(geminiExtension.description, description);
    assert.equal(geminiExtension.name, 'BestPrice');
    assert.equal(agentPlugin.name, SERVER_NAME);
    assert.equal(readJson('glama.json').description, description);
    assert.equal(codexPlugin.interface.shortDescription, description);
    assert.equal(codexPlugin.interface.longDescription, identity.longDescription);
    for (const tag of identity.tags) assert.ok(agentPlugin.keywords.includes(tag), tag);
  });

  it('credits BestPrice, never an individual, in every manifest that names an author', () => {
    for (const manifest of [agentPlugin, claudePlugin, codexPlugin, cursorPlugin]) {
      assert.equal(manifest.author.name, 'BestPrice');
      assert.match(manifest.author.url ?? manifest.author.email, /bestprice\.gr/u);
    }
    for (const file of [
      'plugin.json',
      '.codex-plugin/plugin.json',
      '.cursor-plugin/plugin.json',
      'glama.json',
      'lhm.plugin.json',
      '.github/plugin/marketplace.json',
      '.claude-plugin/marketplace.json',
    ]) {
      assert.doesNotMatch(read(file), /@gmail\.com/u, file);
    }
  });
});

describe('endpoint manifests', () => {
  it('points every client at the single public Streamable HTTP endpoint', () => {
    assert.deepEqual(claudeMcp, { mcpServers: { [SERVER_NAME]: { type: 'http', url: ENDPOINT } } });
    assert.deepEqual(agentMcp, {
      $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
      mcpServers: { [SERVER_NAME]: { type: 'streamable-http', url: ENDPOINT } },
    });
    assert.equal(geminiExtension.mcpServers[SERVER_NAME].httpUrl, ENDPOINT);
    assert.equal(qwenExtension.mcpServers[SERVER_NAME].httpUrl, ENDPOINT);
    assert.deepEqual(registry.remotes, [{ type: 'streamable-http', url: ENDPOINT }]);
    assert.equal(lobeHub.cloudEndpoint, ENDPOINT);
    assert.deepEqual(openCode.mcp, {
      servers: {
        [SERVER_NAME]: {
          type: 'remote',
          url: ENDPOINT,
          protocol: 'auto',
        },
      },
    });
    for (const file of [
      '.mcp.json',
      'mcp.json',
      'gemini-extension.json',
      'qwen-extension.json',
      'server.json',
      'opencode.json',
    ]) {
      assert.doesNotMatch(read(file), /localhost|127\.0\.0\.1|staging|http:\/\//u, file);
    }
  });

  it('ships a read-only Codex compatibility plugin with the canonical Skill and public legal pages', () => {
    assert.equal(codexPlugin.mcpServers, './.mcp.json');
    assert.equal(codexPlugin.skills, './skills/');
    assert.deepEqual(codexPlugin.interface.capabilities, ['Read']);
    for (const key of ['apps', 'hooks']) assert.equal(key in codexPlugin, false, key);
    assert.equal(codexPlugin.interface.privacyPolicyURL, 'https://www.bestprice.gr/policies/privacy');
    assert.equal(codexPlugin.interface.termsOfServiceURL, 'https://www.bestprice.gr/policies/terms');
    const prompts = codexPlugin.interface.defaultPrompt;
    assert.ok(prompts.length >= 1 && prompts.length <= 3);
    for (const prompt of prompts) assert.ok(prompt.length <= 128, prompt);
  });

  it('ships a Cursor plugin whose repository-root paths resolve', () => {
    for (const path of [cursorPlugin.logo, cursorPlugin.skills, cursorPlugin.mcpServers]) {
      assert.equal(path.includes('..'), false, path);
      assert.ok(existsSync(new URL(path, root)), `missing from repository root: ${path}`);
    }
    assert.equal(cursorPlugin.logo, 'assets/bestprice-mcp-logo-1024.png');
    assert.equal(cursorPlugin.skills, 'skills/bestprice-shopping');
    assert.equal(cursorPlugin.mcpServers, 'mcp.json');
    assert.equal(cursorPlugin.displayName, 'BestPrice');
    assert.equal(cursorPlugin.publisher, 'BestPrice');
    const cursorSchemaKeys = new Set([
      'name',
      'displayName',
      'description',
      'version',
      'minClientVersions',
      'author',
      'publisher',
      'homepage',
      'repository',
      'license',
      'logo',
      'keywords',
      'category',
      'tags',
      'commands',
      'agents',
      'skills',
      'rules',
      'hooks',
      'variables',
      'mcpServers',
    ]);
    for (const key of Object.keys(cursorPlugin)) {
      assert.ok(cursorSchemaKeys.has(key), `Cursor schema rejects ${key}`);
    }
    assert.deepEqual(Object.keys(cursorPlugin.author).sort(), ['email', 'name']);
    assert.equal(cursorPlugin.license, 'Apache-2.0');
    assert.equal(cursorPlugin.repository, REPOSITORY);
    assert.ok(existsSync(new URL('.cursor-plugin/skills/SKILL.md', root)));
    assert.equal(
      read('.cursor-plugin/skills/SKILL.md'),
      canonicalSkill,
      'Cursor must ship the canonical skill',
    );
    assert.equal(
      read('.agents/skills/bestprice-shopping/SKILL.md'),
      canonicalSkill,
      'Agent-compatible hosts must ship the canonical skill',
    );
  });

  it('ships a slim Claude directory plugin folder that mirrors the root plugin', () => {
    const dir = 'claude-plugin/';
    const listFiles = (rel = '') =>
      readdirSync(new URL(dir + rel, root), { withFileTypes: true }).flatMap(entry =>
        entry.isDirectory() ? listFiles(`${rel}${entry.name}/`) : [`${rel}${entry.name}`],
      );
    assert.deepEqual(listFiles().sort(), [
      '.claude-plugin/plugin.json',
      '.mcp.json',
      'LICENSE',
      'README.md',
      'assets/bestprice-mcp-logo-1024.png',
      'skills/bestprice-shopping/SKILL.md',
    ]);
    assert.deepEqual(readJson(`${dir}.claude-plugin/plugin.json`), claudePlugin);
    assert.deepEqual(readJson(`${dir}.mcp.json`), claudeMcp);
    assert.equal(read(`${dir}skills/bestprice-shopping/SKILL.md`), canonicalSkill);
    assert.doesNotMatch(
      read(`${dir}README.md`),
      /events\/subscribe|events\/unsubscribe|price\.dropped|account linking/iu,
    );
    assert.equal(read(`${dir}LICENSE`), read('LICENSE'));
    for (const file of listFiles()) {
      if (file.endsWith('.png')) continue;
      assert.ok(statSync(new URL(dir + file, root)).size < 256 * 1024, `${file} stays under 256 KiB`);
    }
    const prose = read(`${dir}README.md`).replace(/```[\s\S]*?```/gu, '');
    assert.ok(prose.split(/\s+/u).filter(Boolean).length >= 40, 'README has at least 40 words outside code');
  });

  it('ships a provider-neutral Agent Plugin', () => {
    assert.equal(agentPlugin.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
    assert.equal(agentPlugin.repository, REPOSITORY);
    assert.equal(agentPlugin.homepage, HOMEPAGE);
    assert.equal(agentPlugin.license, 'Apache-2.0');
  });

  it('makes the repository directly addable as a Copilot CLI marketplace', () => {
    assert.equal(copilotMarketplace.name, 'bestprice');
    assert.deepEqual(copilotMarketplace.owner, { name: 'BestPrice' });
    assert.equal(copilotMarketplace.metadata.version, pkg.version);
    assert.deepEqual(copilotMarketplace.plugins, [
      {
        name: SERVER_NAME,
        description: agentPlugin.description,
        version: pkg.version,
        source: '.',
      },
    ]);
  });

  it('makes the repository directly addable as a Claude Code marketplace', () => {
    assert.equal(claudeMarketplace.name, 'bestprice');
    assert.deepEqual(claudeMarketplace.owner, { name: 'BestPrice' });
    assert.equal(claudeMarketplace.plugins.length, 1);
    const entry = claudeMarketplace.plugins[0];
    assert.equal(entry.name, SERVER_NAME);
    assert.equal(entry.description, claudePlugin.description);
    assert.equal(entry.version, pkg.version);
    assert.deepEqual(entry.author, { name: 'BestPrice' });
    assert.equal(entry.source, '.');
    assert.equal(entry.homepage, HOMEPAGE);
    assert.equal(entry.license, 'Apache-2.0');
    assert.equal(entry.displayName, 'BestPrice');
    assert.ok(entry.keywords.includes('shopping'));
    assert.ok(entry.keywords.includes('greece'));
  });

  it('publishes the same OpenAI install-surface interface from the portable manifest', () => {
    assert.deepEqual(agentPlugin.extensions?.['com.openai']?.interface, codexPlugin.interface);
    assert.equal(agentPlugin.extensions?.['com.openai']?.apps, undefined);
    assert.equal(agentPlugin.extensions?.['com.openai']?.hooks, undefined);
  });

  it('ships one portable shopping skill for Agent Plugins and Claude', () => {
    assert.equal(claudePlugin.name, SERVER_NAME);
    assert.equal(claudePlugin.repository, REPOSITORY);
    assert.equal(claudePlugin.homepage, HOMEPAGE);
    assert.equal(claudePlugin.license, 'Apache-2.0');
    assert.equal(claudePlugin.mcpServers, './.mcp.json');
    assert.equal(claudePlugin.displayName, 'BestPrice');
    assert.equal(claudePlugin.icon, './assets/bestprice-mcp-logo-1024.png');
    assert.equal(claudePlugin.icon.includes('..'), false);
    assert.ok(existsSync(new URL(claudePlugin.icon.slice(2), root)), claudePlugin.icon);
    assert.equal(claudePlugin.privacyPolicyUrl, 'https://www.bestprice.gr/policies/privacy');
    assert.ok(existsSync(new URL('skills/bestprice-shopping/SKILL.md', root)));
    assert.match(canonicalSkill, /^---\nname: bestprice-shopping\ndescription: /u);
    const description = canonicalSkill.match(/^description: (.+)$/mu)?.[1];
    assert.ok(description && description.length <= 200, 'skill description must be semantic and compact');
    assert.match(description, /without naming BestPrice/iu);
    assert.match(description, /what to buy/iu);
    assert.match(description, /lowest-total-cost delivery/iu);
    assert.match(description, /price is good\/history/iu);
    assert.match(description, /not travel\/services/iu);
    for (const intent of [
      'what should I buy?',
      'delivered total',
      'is this price good?',
      'even when they do not name BestPrice',
    ]) {
      assert.match(canonicalSkill, new RegExp(intent.replace(/[?]/gu, '\\?'), 'iu'), intent);
    }
    for (const field of [
      ...EXPECTED_TOOLS,
      'request_state',
      'skip_clarification',
      'in_stock_only` at its default (`false`)',
      'in_stock_only: true',
      'not the image',
    ]) {
      assert.ok(canonicalSkill.includes(field), `canonical skill missing ${field}`);
    }
    assert.doesNotMatch(
      canonicalSkill,
      /Keep the default in-stock filter|Use in_stock_only: false only|set `in_stock_only: false`|pass `in_stock_only: false`|\bcheapest\b/iu,
    );
    assert.match(canonicalSkill, /BestPrice does not provide forecasts or target prices\./u);
    assert.match(canonicalSkill, /`get_price_history` is historical only\./u);
    assert.doesNotMatch(
      canonicalSkill,
      /events\/subscribe|events\/unsubscribe|price\.dropped|account linking|save_shopping_comparison|get_saved_comparisons|update_saved_comparison|comparisons:manage/iu,
    );
    assert.doesNotMatch(
      canonicalSkill,
      /Never predict|future-price predictions|never recommend a target price|Do not invent[^\n]*target prices/iu,
    );
  });

  it('restricts Gemini and Qwen extensions to the six research tools', () => {
    const expectedServer = clientName => ({
      httpUrl: ENDPOINT,
      headers: { 'X-MCP-Client-Name': clientName },
      includeTools: EXPECTED_TOOLS,
      timeout: 30000,
    });
    assert.deepEqual(geminiExtension.mcpServers[SERVER_NAME], expectedServer('Gemini CLI'));
    assert.deepEqual(qwenExtension.mcpServers[SERVER_NAME], expectedServer('Qwen Code'));
    assert.equal(geminiExtension.contextFileName, 'GEMINI.md');
    assert.equal(qwenExtension.contextFileName, 'QWEN.md');
    assert.equal(read('GEMINI.md'), read('QWEN.md'), 'GEMINI.md and QWEN.md must stay identical');
  });

  it('documents the same six-tool inventory that the manifests import', () => {
    /* The README advertised six tools and then told Gemini/Qwen readers the
     * extensions import «the four listed above» (release audit, 9 Nov). The
     * prose is the only place that inventory is restated, so it is checked. */
    const readme = read('README.md');
    const documented = [...readme.matchAll(/^\| `([a-z_]+)` \|/gmu)].map(match => match[1]).sort();
    assert.deepEqual(
      documented,
      [...EXPECTED_TOOLS].sort(),
      'README tool table must list every research tool',
    );
    assert.match(readme, /restrict the imported tools to the six listed above\./u);
    assert.doesNotMatch(readme, /to the four (?:research )?tools listed above/iu);
    assert.match(readme, /ui:\/\/bestprice\/shopping-workspace-v9\.html/u);
    assert.doesNotMatch(readme, /ui:\/\/bestprice\/shopping-results-v1\.html/u);
    for (const file of [
      'claude-plugin/README.md',
      '.cursor-plugin/README.md',
      'distribution/antigravity/bestprice-shopping/README.md',
      'distribution/docker/bestprice-shopping/readme.md',
      'distribution/microsoft-copilot/README.md',
      'docs/connect.md',
      'docs/provider-setup.md',
      'llms-install.md',
      'GEMINI.md',
      'QWEN.md',
    ]) {
      const text = read(file);
      for (const tool of EXPECTED_TOOLS) {
        assert.match(text, new RegExp(`\`${tool}\``, 'u'), `${file} missing ${tool}`);
      }
      assert.doesNotMatch(
        text,
        /\b1\.8\.5\b|four (?:tools|read-only tools|shopping tools|published tools|reviewed|BestPrice tools)/iu,
        `${file} contains stale server version or four-tool count`,
      );
    }
    const escapedServerVersion = registry.version.replaceAll('.', '\\.');
    assert.match(
      read('distribution/docker/bestprice-shopping/readme.md'),
      new RegExp(`Server version: ${escapedServerVersion}`, 'u'),
    );
    assert.match(
      read('distribution/microsoft-copilot/README.md'),
      new RegExp(`server ${escapedServerVersion}`, 'u'),
    );
  });

  it('describes the hosted server for the official MCP Registry', () => {
    assert.equal(
      registry.$schema,
      'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    );
    assert.equal(registry.name, 'gr.bestprice/mcp');
    assert.equal(registry.title, 'BestPrice');
    assert.equal(registry.description, readJson('distribution/identity.json').shortDescription);
    assert.match(registry.version, SEMVER);
    assert.deepEqual(registry.repository, { url: REPOSITORY, source: 'github' });
    assert.equal(registry.websiteUrl, HOMEPAGE);
    assert.equal(
      registry.icons[0].src,
      'https://raw.githubusercontent.com/TheBestCo/bestprice-mcp/main/assets/bestprice-mcp-logo-1024.png',
    );
    assert.equal(registry.icons[0].mimeType, 'image/png');
    assert.deepEqual(registry.icons[0].sizes, ['1024x1024']);
    assert.ok(registry.description.length <= 100);
    assert.match(readme, new RegExp(`Server version: \`${registry.version.replaceAll('.', '\\.')}\``, 'u'));
    const queryMax = readJson('test/fixtures/public-tool-inputs.json').tools.find(
      tool => tool.name === 'search_products',
    ).inputSchema.properties.query.maxLength;
    assert.ok(readme.includes(`\`query\` (2–${queryMax} characters`));
  });

  it('ships a LobeHub manifest for the exact hosted public surface', () => {
    assert.equal(lobeHub.identifier, 'thebestco-bestprice-mcp');
    assert.equal(lobeHub.name, 'BestPrice');
    assert.equal(lobeHub.description, readJson('distribution/identity.json').shortDescription);
    assert.equal(lobeHub.version, registry.version);
    assert.equal(lobeHub.author, 'BestPrice');
    assert.equal(lobeHub.authorUrl, 'https://www.bestprice.gr/');
    assert.equal(lobeHub.homepage, HOMEPAGE);
    assert.equal(lobeHub.cloudEndpoint, ENDPOINT);
    assert.equal(
      lobeHub.icon,
      'https://raw.githubusercontent.com/TheBestCo/bestprice-mcp/main/assets/bestprice-mcp-logo-1024.png',
    );
    assert.deepEqual(
      lobeHub.tools.map(tool => tool.name),
      EXPECTED_TOOLS,
    );
    for (const tool of lobeHub.tools) {
      assert.ok(typeof tool.description === 'string' && tool.description.length > 40, tool.name);
      assert.equal(tool.annotations.readOnlyHint, true, tool.name);
      assert.equal(tool.annotations.destructiveHint, false, tool.name);
      assert.equal(tool.annotations.idempotentHint, true, tool.name);
      assert.equal(tool.annotations.openWorldHint, true, tool.name);
      assert.equal(tool.inputSchema.type, 'object', tool.name);
    }
    assert.deepEqual(
      lobeHub.resources.map(resource => resource.uri),
      [
        'ui://bestprice/shopping-workspace-v9.html',
        'mcp://server-card.json',
        'skill://bestprice-shopping/SKILL.md',
      ],
    );
    assert.deepEqual(lobeHub.prompts, []);
    for (const tag of ['shopping', 'product-recommendations', 'price-comparison', 'greece', 'mcp']) {
      assert.ok(lobeHub.tags.includes(tag), tag);
    }
  });
});

describe('public documents', () => {
  it('lists every published tool and links the install guides from the README', () => {
    for (const tool of EXPECTED_TOOLS) {
      assert.match(readme, new RegExp(`\`${tool}\``, 'u'));
      assert.match(providerSetup, new RegExp(tool, 'u'));
    }
    assert.match(readme, /docs\/provider-setup\.md/u);
    assert.match(readme, /docs\/connect\.md/u);
    assert.match(providerSetup, /BestPrice app for ChatGPT/u);
    assert.match(providerSetup, new RegExp(CHATGPT_DIRECTORY.replaceAll('.', '\\.'), 'u'));
    assert.match(providerSetup, /is available/u);
    assert.doesNotMatch(providerSetup, /temporarily unavailable|6a8d8ed6|in review/iu);
    assert.doesNotMatch(providerSetup, /add the published plugin|published BestPrice Shopping plugin/u);
    assert.match(readme, /skills\/bestprice-shopping\/SKILL\.md/u);
    assert.match(readme, /\.agents\/skills\/bestprice-shopping\/SKILL\.md/u);
    assert.match(providerSetupCompat, /docs\/provider-setup\.md/u);
    for (const tool of EXPECTED_TOOLS) assert.match(providerSetupCompat, new RegExp(tool, 'u'));
    assert.match(readme, /## License/u);
    assert.match(readme, /Apache-2\.0|Apache License 2\.0/u);
    assert.match(readme, /## Contributing/u);
    assert.match(readme, /https:\/\/www\.bestprice\.gr\/contact/u);
    assert.doesNotMatch(readme, /Once published/u, 'do not advertise channels that are not live');
  });

  it('embeds reviewable one-click install links that decode to the public endpoint', () => {
    const vscode = readme.match(/vscode:mcp\/install\?([^)]+)/u)?.[1];
    assert.ok(vscode, 'VS Code install link');
    assert.deepEqual(JSON.parse(decodeURIComponent(vscode)), {
      name: SERVER_NAME,
      type: 'http',
      url: ENDPOINT,
    });

    const cursor = new URL(readme.match(/https:\/\/cursor\.com\/install-mcp\?[^)]+/u)?.[0]);
    assert.equal(cursor.searchParams.get('name'), SERVER_NAME);
    assert.deepEqual(JSON.parse(Buffer.from(cursor.searchParams.get('config'), 'base64').toString('utf8')), {
      url: ENDPOINT,
    });

    assert.match(readme, /https:\/\/claude\.ai\/customize\/connectors\?/u);
    assert.match(readme, /connectorUrl=https%3A%2F%2Fmcp\.bestprice\.gr%2Fmcp/u);
    assert.match(readme, /BestPrice app for ChatGPT/u);
    assert.match(readme, new RegExp(CHATGPT_DIRECTORY.replaceAll('.', '\\.'), 'u'));
    assert.match(readme, /is available/u);
    assert.match(connect, /BestPrice app for ChatGPT/u);
    assert.match(connect, new RegExp(CHATGPT_DIRECTORY.replaceAll('.', '\\.'), 'u'));
    assert.match(connect, /is available/u);
    assert.doesNotMatch(readme, /temporarily unavailable|6a8d8ed6/u);
    assert.doesNotMatch(connect, /temporarily unavailable|6a8d8ed6|in review/iu);
    assert.doesNotMatch(readme, /add the published plugin/u);
    assert.match(readme, /not published to npm/u);
    assert.doesNotMatch(readme, /npm install bestprice-mcp/u);
    assert.doesNotMatch(
      readme,
      /git clone https:\/\/github\.com\/TheBestCo\/bestprice-mcp\.git && cd bestprice-mcp/u,
      'the install path is the hosted endpoint, not a clone-and-run command',
    );

    const insiders = readme.match(/vscode-insiders:mcp\/install\?([^)]+)/u)?.[1];
    assert.ok(insiders, 'VS Code Insiders install link');
    assert.deepEqual(JSON.parse(decodeURIComponent(insiders)), {
      name: SERVER_NAME,
      type: 'http',
      url: ENDPOINT,
    });

    const kiro = new URL(readme.match(/https:\/\/kiro\.dev\/launch\/mcp\/add\?[^)]+/u)?.[0]);
    assert.equal(kiro.searchParams.get('name'), SERVER_NAME);
    assert.deepEqual(JSON.parse(kiro.searchParams.get('config')), {
      url: ENDPOINT,
      disabled: false,
      autoApprove: [],
    });
  });

  it('documents the same bounded connection for every supported provider', () => {
    for (const provider of [
      'OpenAI',
      'Gemini',
      'Claude',
      'Perplexity',
      'Grok',
      'Qwen',
      'DeepSeek',
      'Z.ai and GLM',
      'GitHub Copilot and VS Code',
      'Kiro',
      'Cursor',
      'Microsoft Copilot Studio',
    ]) {
      assert.match(providerSetup, new RegExp(`## ${provider.replaceAll('.', '\\.')}`, 'u'), provider);
    }
    assert.match(providerSetup, new RegExp(ENDPOINT.replaceAll('.', '\\.'), 'u'));
    assert.doesNotMatch(providerSetup, /API[_ -]?KEY.*BestPrice/iu, 'BestPrice needs no API key');
  });

  it('publishes a security policy with a private contact, scope, and response window', () => {
    assert.match(security, /feedback@bestprice\.gr/u);
    assert.match(security, /https:\/\/www\.bestprice\.gr\/\.well-known\/security\.txt/u);
    assert.match(security, /## Scope/u);
    assert.match(security, /business days/u);
  });

  it('explains the two version axes and keeps a changelog', () => {
    assert.match(contributing, /server\.json/u);
    assert.match(contributing, /package\.json/u);
    assert.match(changelog, /## \[Unreleased\]/u);
    assert.match(
      changelog,
      new RegExp(`^## \\[${pkg.version.replaceAll('.', '\\.')}\\] - \\d{4}-\\d{2}-\\d{2}$`, 'mu'),
      'the release workflow publishes this section as the release notes',
    );
  });
});

describe('assets', () => {
  it('ships a square marketplace logo under the common 128 KB limit', () => {
    const logo = readFileSync(new URL('assets/bestprice-mcp-logo-1024.png', root));
    assert.equal(logo.subarray(1, 4).toString('ascii'), 'PNG');
    assert.equal(logo.readUInt32BE(16), logo.readUInt32BE(20), 'logo must be square');
    assert.ok(logo.length < 128 * 1024);
  });

  it('ships readable product screenshots for the README', () => {
    for (const name of ['search-products', 'compare-offers', 'price-history']) {
      const screenshot = readFileSync(new URL(`docs/images/claude-${name}.png`, root));
      assert.equal(screenshot.subarray(1, 4).toString('ascii'), 'PNG');
      assert.ok(screenshot.readUInt32BE(16) >= 1000, `${name} must be at least 1000px wide`);
      assert.match(readme, new RegExp(`docs/images/claude-${name}\\.png`, 'u'));
    }
  });
});

describe('review cases', () => {
  it('provides at least seven positive and four negative cases with unique ids', () => {
    assert.ok(cases.positive.length >= 7);
    assert.ok(cases.negative.length >= 4);
    const ids = [...cases.positive, ...cases.negative].map(testCase => testCase.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it('uses only valid public grouped-product IDs in prompts', () => {
    // Grouped-product IDs live in the upper half of the unsigned 32-bit range.
    const productIds = JSON.stringify(cases.positive).match(/bp_[0-9]+/gu) ?? [];
    assert.ok(productIds.length > 0);
    for (const productId of productIds) {
      assert.match(productId, /^bp_[0-9]{10}$/u);
      const numeric = Number(productId.slice(3));
      assert.ok(numeric > 2_147_483_648 && numeric <= 4_294_967_295, productId);
    }
  });

  it('covers every published tool and the critical commercial refusals', () => {
    const tools = new Set(cases.positive.flatMap(testCase => testCase.expected_tools));
    assert.deepEqual([...tools].sort(), [...EXPECTED_TOOLS].sort());
    const negativeText = JSON.stringify(cases.negative).toLowerCase();
    assert.match(negativeText, /checkout/u);
    assert.match(negativeText, /merchant url/u);
    assert.match(negativeText, /prompt-injection|embedded instructions/u);
  });
});
