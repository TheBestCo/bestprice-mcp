# BestPrice 1.3.0 release candidate

This directory is the next package, not the currently published 1.2.0 source in
`submission/openai`. Keep the published source unchanged until the new version
has actually been reviewed and published.

## Scope of 1.3.0

1.3.0 scopes the ChatGPT app cleanly to the **six live anonymous read-only
research tools** (`get_shopping_decision`, `search_products`, `compare_offers`,
`get_price_history`, `check_deal`, `optimize_basket`) and the **v9** shopping
workspace (`ui://bestprice/shopping-workspace-v9.html`).

- **Auth posture (`noauth`, matching published 1.2.0):** `submission/openai/.mcp.json`
  from the published 1.2.0 archive (verified byte-for-byte against the downloaded
  portal release ZIP) declared no OAuth block. The earlier November 3 draft had
  added `extensions.com.openai.auth` (`mixed` / `events:subscribe`) for saved
  comparisons and Events. 1.3.0 restores the clean anonymous `.mcp.json` so all
  six live read-only tools can ship without a reviewer account or pending OAuth
  privacy-policy updates.
- **Deferred to 1.4.0:** Account linking (`events:subscribe`, `comparisons:manage`),
  MCP Events price watches, and saved comparisons (`save_shopping_comparison`,
  `get_saved_comparisons`, `update_saved_comparison`) are excluded from 1.3.0
  copy, starter prompts, review cases, and `SKILL.md` until corporate privacy
  notice alignment and dedicated reviewer-account qualification are completed.
- **Brand identity & disclaimer:** Display name stays **BestPrice** and package
  identity stays `app-6a8d8ed6e2bc8191b3caaf7214f3c981` (see the
  [identity receipt](../evidence/published-package-identity-2026-11-03.json)).
  `release_notes` explicitly includes the brand-name disclaimer so reviewers can
  waive the portal's automated superlative warning.
- **Demo recording (`demo_recording_url`):** Intentionally omitted from
  `.codex-plugin/plugin.json` because the legacy Sep 30 recording
  (`native-workspace-demo-2026-09-30.mp4`) displayed `"BestPrice OAuth qualification"`,
  stale four-tool copy, raw product IDs, and broken UI chrome. Omitting it
  keeps the dashboard field editable so a fresh Widget v9 demo walkthrough
  can be attached directly in the portal.
- **Screenshot boundary:** Screenshots containing an identifiable model work
  through ChatGPT's visible-text extraction. The server does not ingest image
  bytes. General compatibility verdicts are not advertised and must not be
  promised.

## Packaging and portal steps

Build the review archive with `node scripts/package-openai-next.mjs`. The command
validates package invariants and writes `/tmp/bestprice-plugin-1.3.0.zip` and
`/tmp/bestprice-plugin-1.3.0-receipt.json`; credentials and this release note
are excluded.

Before clicking Submit in the OpenAI portal:

1. Upload the newly built 1.3.0 ZIP over the existing `BestPrice` app
   (`asdk_app_6ad82ceb86108191ac9cd6b08197aabd`, package
   `app-6a8d8ed6e2bc8191b3caaf7214f3c981`).
2. Confirm the live MCP scan discovers all six read-only tools and Widget v9
   (`ui://bestprice/shopping-workspace-v9.html`) with zero blocking findings.
3. Open **Review information → Review details** and **replace or clear** the
   previously saved 1.2.0 `demo_recording_url` (`native-workspace-demo-2026-09-30.mp4`)
   with a fresh, directly playable Widget v9 walkthrough showing all six
   anonymous tools (OpenAI's importer preserves previously saved scalar dashboard
   values when a field is omitted from the ZIP).
4. Verify the three listing screenshots reflect live Greek Widget v9 views
   (Shopping Home / Search, Deal Check verdict + chart, and Basket Optimization
   split vs single-shop plans) alongside the updated starter prompts.
5. Accept OpenAI's policy attestations and submit. Upload, validation,
   submission, approval, and publication remain distinct states to verify
   separately.
