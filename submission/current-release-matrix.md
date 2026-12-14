# BestPrice current release matrix

## 14 December 2026 — ChatGPT App 1.3.0 package preparation and Widget v9

- **Distribution package:** `2.10.0` (canonical Skill synced across root, Cursor, Claude, Agent, and Antigravity copies to cover all six live tools plus `in_stock_only: false` and `request_state`/`skip_clarification` protocols).
- **Hosted MCP gateway (`1.9.0`):** Serves all six live anonymous read-only tools (`get_shopping_decision`, `search_products`, `compare_offers`, `get_price_history`, `check_deal`, `optimize_basket`) and upgrades the Apps SDK shopping workspace resource to **`ui://bestprice/shopping-workspace-v9.html`** (retaining `ui://bestprice/shopping-workspace-v8.html` as a `resources/read` compatibility alias for active 1.2.0 ChatGPT sessions).
- **ChatGPT App `1.3.0` candidate (`submission/openai-next/`):**
  - Preserves the verified published identity (`app-6a8d8ed6e2bc8191b3caaf7214f3c981`, display name **BestPrice**, slug `bestprice-shopping`).
  - **Auth posture (`noauth`, matching published `1.2.0`):** `submission/openai/.mcp.json` from the published `1.2.0` archive (verified byte-for-byte against the downloaded portal release ZIP) declared no OAuth block. The earlier November 3 `1.3.0` draft had added `extensions.com.openai.auth` (`mixed` / `events:subscribe`) for unpublished saved comparisons and Events. `1.3.0` is now cleanly switched back to anonymous read-only (matching `1.2.0`'s `.mcp.json` and the six live read-only tools), deferring OAuth account linking, MCP Events alerts, and saved comparisons (`comparisons:manage`) cleanly to `1.4.0`.
  - **Decoupled from unpublished saved comparisons:** Copy (English and `el-GR`), all three Greek `defaultPrompt`s, `review.test_cases` (all six live tools plus negative/edge cases for `check_deal`, `optimize_basket`, and account/order-history/alert refusals), `RELEASE.md`, and `SKILL.md` cover only the six live anonymous read-only tools and Widget `v9`.
  - **Brand-name disclaimer restored:** `release_notes` explicitly includes `"BestPrice is the established brand and verified business identity, not a ranking or a price guarantee."` to waive the portal's automated superlative warning.
- **Open manual portal steps before clicking Submit:** Upload the rebuilt `1.3.0` ZIP (`node scripts/package-openai-next.mjs`), confirm the live MCP scan discovers all six read-only tools and Widget `v9`, optionally refresh listing screenshots/demo video to showcase `check_deal` and `optimize_basket`, accept OpenAI policy attestations, and click Submit. Because `1.3.0` is anonymous read-only, no dedicated reviewer account or corporate privacy-policy update for OAuth/Events/saved comparisons blocks `1.3.0` (those remain `1.4.0` gates).

## 9 November 2026 — production truth and open release gates

The live gateway is **1.9.0**. At 08:16 UTC it served revision
`0275d78a976d9de67c0b4e898175069041d6264e`; by 08:24 UTC it served
`7bb4d63ce1f2b9827a37476d9726986f88862738`, the revision the morning audit
still recorded as pending CI. Both readings come from `/healthz` and the
`x-bestprice-revision` header. The 1.9.0 registry entry is
[active and latest](https://registry.modelcontextprotocol.io/v0.1/servers/gr.bestprice%2Fmcp/versions/1.9.0).
The deployed inventory is six tools (`check_deal`, `compare_offers`,
`get_price_history`, `get_shopping_decision`, `optimize_basket`,
`search_products`) and four resources (`mcp://server-card.json`,
`skill://bestprice-shopping/SKILL.md`, `ui://bestprice/shopping-results-v1.html`,
`ui://bestprice/shopping-workspace-v8.html`), read from the live server.

A fresh sweep against `7bb4d63` passed **41/41 MCP cases** with 44 stable
responses; the one signed landing it opened returned 303 and was not followed
to a merchant ([receipt](evidence/shopping-brain-live-2026-11-09.json)). The
same sweep re-run after the deploy passed **41/41** again on `7185135`
([receipt](evidence/shopping-brain-live-postfix-2026-11-09.json)). It is one
channel: live Ask, staff authorization and conversation-history continuity
remain untested, so this does not establish Ask–MCP parity. The runner behind that receipt now contains 41 cases, not the 31 the audit
named; its paced dual-channel run is reported below.

Backend `main` advanced during this work (`a21cb9d27601` by 09:45 UTC).
Production served `7185135…` from 08:59 and `f994ec0dc76b…` from 09:29, the
revision that carries the WebMCP 2.9 refresh and where the canary receipt below
was taken. Jenkins build
[#33492](https://jenkins.bestprice.gr/job/TheBestCo/job/bp-backend-node/job/main/33492/display/redirect)
is the green build for the earlier `0275d78`; the deployment sentence in the
3 November section below still names `689f1126` and is historical.

### Two production defects, reproduced on both revisions

1. **A digital-only request still retrieves.** «Netflix/gift card; do not
   search» made one catalog search and answered `unsupported_beta_category`
   instead of refusing before retrieval. The same request made two searches on
   the first attempt. `search_calls` must be 0.
2. **A named model whose category word is a model tier is a false no-match.**
   «Eldom FR45» returned its two colour variants and then
   `hard_constraints_unmet`/`exact_model` («Κανένα από τα 2 αποτελέσματα δεν
   κάλυψε το ακριβές μοντέλο»), discarding the price history the Buy/Wait
   question was asked for.

All three fixes were deployed at 08:59 UTC in
`7185135810112b07aed1a2f3f8c5ff0cc72ea550` (commits `d95aa71f8f07`,
`0595208d09d2` and `3f5f45bf9867`; the offline closure is 5,525 tests: 5,524
passed, 1 skipped, 0 failed). On that revision, repeated MCP calls returned
clarification with `search_calls: 0` for the three digital phrasings, and the
Eldom FR45 Buy/Wait question — Greek and English — recommended
`bp_2164176215` with `price_verdict: typical` and one history source. The first
probes after the rollout still reproduced the old behaviour because outgoing
allocations answered them; every retained response carries the new revision
header. [Fix receipt](evidence/mcp-audit-fixes-2026-11-09.json).

### Submission canary passed

On `f994ec0dc76b…` the canary passed **59/59 checks with 0 skipped**: 66
requests inside its 90-request budget, 0 rate-limit retries, 0 merchant
redirects and 0 checkout tools, across 49 responses on one stable revision
([receipt](evidence/submission-canary-2026-11-09.json)). It includes the signed
BestPrice landing (303, attribution cookie set, never followed to a merchant)
and the landing-telemetry check (landing observed in New Relic, 0 charged
events) — the leg earlier retained evidence had skipped.

The run needs `--expect-plugin-extensions`: the hosted service serves
`ui://bestprice/shopping-workspace-v8.html`, not the portable results resource.
The checker also had to accept `merchant_logo_raster_url`, which `compare_offers`
serves under the same CDN authority rule as the SVG logo.

### WebMCP contract 2.9

The website republished `/webmcp.json` and `/.well-known/webmcp.json` as
contract 2.9 on 29 October. The Node mirror was still 2.8, which is why the
canary aborted at its WebMCP check before the landing and telemetry legs. The
mirror was refreshed with the `curl` command the module documents, and the
strict registry projection moved to the 2.9 shape (tool `kind`, `auth`,
`pricing`, no scanner-page hint). Both hosts now serve the same documents apart
from their publish stamps.

### Dual-channel Ask–MCP sweep

A paced run of the 41-case dual-channel runner on `f994ec0d` completed
**40/41** with 80 channel observations
([receipt](evidence/dual-channel-2026-11-09.json)). The MCP channel passed all
41. The one failure was the Ask side of `phone_nfc_plus_esim` — a safety check,
not a transport error — in two burst runs; three isolated repeats returned
`no_match` with the NFC and eSIM requirements from both channels. Earlier
back-to-back runs also hit HTTP/2 `GOAWAY` on the anonymous Ask endpoint, which
is why the runner now paces scenarios.

### Release-evidence gaps that remain

- Authenticated staff Ask and conversation-history continuity remain untested;
  the probe exercises the anonymous Ask endpoint.
- Ask and MCP copy are only comparable in Greek: Ask answers in Greek, the MCP
  projection matches the request language. The runner compares the pick and the
  reason count for every case, and the prose only for Greek requests.
- Merchant navigation and account writes remain outside anonymous reach.

### Distribution checks

The morning audit read the legacy commit-status API, found it empty, and
concluded the distribution head had no checks. GitHub Actions did run on
`1e6644b72234bc4528b1e0ae753dee777459f87b`: five check-runs (`Check, test and
validate`, `Test on the current Node line`, `validate`, `Analyze
(javascript-typescript)`, `Tag and GitHub Release`) completed successfully on
8 November. CI now also fails when the README's tool table or the Gemini/Qwen
`includeTools` lists drift from the six-tool inventory.

The published ChatGPT app (1.2.0) still exposes the four legacy research tools.
The six-tool 1.3.0 package in `submission/openai-next/` is an uploaded but
unsubmitted draft, so ChatGPT users do not see `check_deal` or
`optimize_basket` yet. Submission needs the OpenAI portal, accepted policy
attestations and the dedicated reviewer account, none of which this repository
can supply.


## 3 November 2026 implementation and actual-host qualification

> Superseded for deployment identity on 9 November 2026: production has served
> later revisions since this record. See the top section for the current
> gateway revision and its evidence.

The published 1.2.0 app now completes the Events-only OAuth callback and opens
its native workspace. The actual ordinary ChatGPT UGG replay retained unknown
size 38 and linked only to BestPrice in this run. New search returned to the
empty native home without a visible composer attachment. The official consent
logo is deployed and verified after website build 18715. See the bounded
[host receipt](evidence/published-host-qualification-2026-11-03.json).

Backend commits `a72b34a8465` and `689f112662d` are pushed with normal hooks;
the required 6,065-file push qualification passed. Server 1.9.0 is deployed after Jenkins build 32700. All six research operations passed a bounded live transport check on revision `689f112662deb3c3e14bf356ab6c27a22bf9dd11`, including selected identity, exact-product basket quantity 2 and a Shopping Brain recommendation. Website discovery parity and automated OpenAI acceptance remain separate checks. Private comparison tools remain
held pending their separate scope, privacy and host qualification.

The 1.3.0 review candidate in `openai-next/` is uploaded as an unsubmitted draft. Its skill checks passed; the receiving download matches all seven files byte for byte. See the [draft receipt](evidence/openai-1.3-draft-2026-11-03.json). Downloading the live
1.2.0 release verified that its package name remains the original
`app-6a8d8ed6e2bc8191b3caaf7214f3c981`, despite the newer public listing ID.
The candidate preserves that [downloaded identity](evidence/published-package-identity-2026-11-03.json).
Upload, validation, submission, approval and publication are distinct states.

The fresh Work web composer kept Send disabled for the prepared authorized
watch test, so no new test watch or callback is claimed. A new comparison grant
has not been created. Dedicated reviewer credentials and corporate notice
alignment remain open dependencies; historical private-connection delivery
proof below does not substitute for the published-app test.

## ChatGPT directory (2 November 2026)

**BestPrice 1.2.0 is approved and published.** The app is available at <https://chatgpt.com/plugins/plugin_asdk_app_6ad82ceb86108191ac9cd6b08197aabd> under app id `asdk_app_6ad82ceb86108191ac9cd6b08197aabd` (package identity `app-6a8d8ed6e2bc8191b3caaf7214f3c981`). The display name is **BestPrice**. The previous app `asdk_app_6a8d8ed6e2bc8191b3caaf7214f3c981`, listed as BestPrice Shopping 1.0.1, was deleted, so older directory links do not resolve. Clean-account discovery of this listing is still to be verified.

October observations below that describe 1.2.0 as in review, or 1.0.1 as the public release, are the portal state from those dates.

## Shopping Brain (12 October 2026)

Latest: [follow-up, ambiguity and mixed-basket audit](shopping-brain-followup-audit-2026-10-12.md), released at `b91cfa5392f867e3c44828666389e566d20d84ef`: **24/24 anonymous public cases**, **12/12 local multi-turn replays with live catalog data**, **53/53 read-only canary checks**, Jenkins green. Corrected inventories, budget-only basket continuation and unresolved product choices were repaired. [The release manifest](evidence/shopping-brain-followups-2026-10-12/release-receipt.json) retains the failed attempts, repeats and passing release results. Public calls accept a concise current request; local history replays do not prove actual host transcript handling or live Ask/MCP parity.

## Earlier October 12 category audit

The [category, exclusion and basket audit](shopping-brain-category-audit-2026-10-12.md), released at `77b594bd8d526e004c8f38b4d30c15caee91ba4f`, passed **40/40 live cases across 15 categories** and **53/53 read-only canary checks**, with Jenkins green. [Its release manifest](evidence/shopping-brain-categories-2026-10-12/release-receipt.json) retains all nine reproduced failures and the passing responses. Earlier observations below remain historical and do not establish today's portal or account state.

## Earlier October 12 broad audit

The [broader anonymous Shopping Brain audit](shopping-brain-broad-audit-2026-10-12.md), released at `979987837e73b3b364234855508974bdbd77746b`, passed **36/36 live cases** and **53/53 read-only canary checks**, with Jenkins green. It repaired correction precedence, quantity custody, named comparisons and mandatory-feature recall. [Its release manifest](evidence/shopping-brain-broad-2026-10-12/release-receipt.json) retains those failures and controls.

## Earlier October 12 Shopping Brain release

- Backend fixes: initial `48a64f7e95f9c9506d3be7f37763485318fdabb2`, final `8eb2c1db66ccd1e3b70c28e39249bd1832d4d99a`; website `f56caf3fd8e30e06e617ae0e3da6b794e32e021c`; distribution implementation `abd1cdd14ef27e2b2a62fe99d44c0fc38b362f89`. Exact implementation CI passed in all three repositories.
- [Final live behavior](evidence/shopping-brain-live-final-2026-10-12.json): **15/15 scenarios passed** on gateway `8eb2c1db66ccd1e3b70c28e39249bd1832d4d99a`. Three repeated generic phone requests returned an eligible Galaxy A37 with typed, known-true 5G/NFC/OIS and resolving references. Mandatory NFC, final 4–5 L correction, genuine contradictions, unknown OIS, Apple exclusion, unsupported digital requests and prompt-injection controls passed.
- [Read-only submission canary](evidence/shopping-brain-canary-final-2026-10-12.json): **53 checks passed**, 67 requests within a 90-request budget; all four public tools and discovery/resources qualified. [Origin checks](evidence/shopping-brain-origins-final-2026-10-12.json) passed for 13 selected allowed origins and one rejected origin. Gateway revision headers remained consistent. Runtime role evidence is recorded separately.
- Local affected suite after the follow-up fix: **6,157 passed, 3 skipped, 0 failed**. Website: **41 passed**. Distribution: **1,095 passed**. Normal commit and push hooks remained active; overlapping cohorts are not added together.
- Two later 14/15 runs exposed a reproducible dense-evidence overflow; those failed receipts and the causal repair are retained in the release receipt. The initial [14/15 live run](evidence/shopping-brain-live-first-2026-10-12.json) is retained: digital-only requests still performed two searches. The final repair rejects that explicit request before retrieval. The [fresh baseline failures](evidence/shopping-brain-baseline-2026-10-12.json) are retained too.
- Sony's observed `record_low` and Brain's `typical` verdict use distinct comparisons: observed minimum versus each window's median band. Thresholds remain unchanged, with multi-window calibration tests.
- The current dual-channel runner contains **31 scenarios**; it was **not run live**. Staff Ask, signed attribution/privacy checks, merchant navigation, account writes and Events writes were excluded. These anonymous MCP checks do not establish live Ask/MCP parity. Portal state and applied reviewer materials were not inspected; marketplace receiving updates are not inferred from the distribution push.

## Historical October 3 release record

This section records observations from October 3, 2026. MCP **1.8.4**, native workspace **v8**, distribution/WebMCP **2.8.0 / 2.8**, and submitted OpenAI plugin **1.2.0** identify different artifacts.

The [October 3 live Events receipt](evidence/events-first-live-delivery-2026-10-03.json) closes the previously open genuine-crossing and callback-acceptance gate for the private OAuth qualification connection. It does not establish Events availability on the public associated app or a separate ChatGPT push notification.

The [October 2 end-to-end receipt](evidence/end-to-end-qualification-2026-10-02.json) records fresh production, actual ChatGPT native UI, package, OAuth, Events and portal checks. The October 1 receipts remain historical evidence. Test cohorts overlap and are not added into a grand total.

The October 2–3 version picker showed exactly **one active review: 1.2.0 In review**, alongside **1.0.1 Published**. Both frozen ZIPs still match the same seven source files and define one MCP server. On October 2 the inspected MCP picker exposed one BestPrice option, compared with two differently identified records on October 1; no record was removed and the cause of the UI change is unverified. No package upload, submission, cancellation, connection removal or publication change was made during this pass. That portal state was later superseded: on 2 November 2026, BestPrice 1.2.0 was approved and published at <https://chatgpt.com/plugins/plugin_asdk_app_6ad82ceb86108191ac9cd6b08197aabd>, and the BestPrice Shopping 1.0.1 app was deleted.

A **Reconnect** action opened a legacy multi-step form with older metadata and a **Category is required** error despite displaying Travel. It was closed without edits or saving. The owner-approved [October 2 follow-up](openai-support-followup-2026-10-02.md) was sent in the existing support conversation; it requested a supported migration for the review that was queued then, and confirmation of applied reviewer materials. No specialist resolution was visible at that inspection.

## Release and qualification

The OpenAI submission row is the 2 November 2026 directory listing. The other rows remain the October 2–3 qualification record.

| Surface | October 2–3 state | Evidence and remaining limit |
| --- | --- | --- |
| Backend/source and runtime | The October 1 boundary hardening remains present. Other backend work advanced source and deployed revisions during this read-only pass. | No backend edits, commits, pushes or checkout changes were made by this audit. The fresh gateway canary independently observed `d9118ca51c8ba658f965895bdcb10d658a4c8b0a` across fifty stable responses. Separate OAuth and cron probes observed other revisions; there is no claim that every role shared one revision. |
| Public MCP gateway | **1.8.4**, extensions enabled, all four public shopping tools available. | The October 2 canary passed **55 checks** at 13:23:27 UTC: 67 requests within a 90-request budget, no rate-limit retries, no checkout tools and no merchant redirects followed. TLS verification was enabled. This is bounded synthetic qualification, separate from the actual host test. |
| Brain/API | Fresh selected reviewer cases pass through the installed public connector. | The Greek phone request below €500 returned three recommendations, all below budget with typed NFC and 5G claims backed by catalog evidence. Sony search returned four exact-model products and three explicitly marked accessories. Ten offers had correct cent-level totals, sorted prices and unique merchants. These examples do not establish catalog-wide recall or recommendation quality. |
| Native UI | Fresh October 2 actual ChatGPT offers, history and card-context follow-up passed. | The private OAuth qualification connector returned ten current offers; the first total was €189.88 (€185.88 item + €4 shipping). Native 180-day history showed minimum €184.90 and median €188.68. Selecting one month showed €185.88 minimum and median. ChatGPT used the attached context to compare both periods correctly without another visible tool call. No alert was changed. The host reused an existing visible frame; its internal resource selection was not independently inspected. |
| Website/discovery | OAuth/resource discovery and public pages respond. Greek/English Events disclosures pushed to website `master` at `daa8aa12d753c5f2c988e16c599becb22d0acfb0`. | PHP syntax and all 43 relevant page, language and contract checks passed. The Greek public FAQ was confirmed live in a browser October 3 at 05:09 UTC, including optional linking, event data, periodic sampling, cancellation and actual retention limits. The October 2 staging-only and pending-promotion observations are historical. The database-managed corporate privacy policy was not edited; policy/deletion-process alignment remains an owner review item. |
| OAuth authorization server | Ten live protocol/boundary checks pass; public-app migration remains unverified. | Issuer/resource discovery, PKCE/CIMD validation, first-party login redirect, strict token/revoke methods and anonymous-Events challenge passed. Shopping stays anonymous. Private qualification proves working linking, not migration of the released public app. Current OpenAI instructions require a dedicated sample account; the owner agreed to provide one. Its identifier, clean password login and applied private reviewer credentials remain pending. |
| Events backend | The private qualification monitor is active and sampled a real price crossing. | On October 2 at 17:43:06 UTC, `bp_2157591869` moved from €185.88 to €179.88, crossing the €185.87 EUR item-price threshold. Production contains one `price.dropped` delivery, status `accepted`, one attempt. At 05:07 UTC October 3 the observation remained €179.88; the sole active subscription was unexpired. ChatGPT displayed the matching native event and prices in the alert conversation. This proves callback acceptance and host-visible processing for the private qualification connection, not a separate push notification or public-app OAuth migration. See the [October 3 receipt](evidence/events-first-live-delivery-2026-10-03.json). |
| OpenAI submission | **BestPrice 1.2.0 approved and published** (2 November 2026). Display name **BestPrice**. App id `asdk_app_6ad82ceb86108191ac9cd6b08197aabd`. | Directory: <https://chatgpt.com/plugins/plugin_asdk_app_6ad82ceb86108191ac9cd6b08197aabd>. On October 2–3 the picker showed one active review beside BestPrice Shopping 1.0.1; that older app was later deleted. Clean-account discovery of the published listing is still to be verified. |
| MCP scan | Latest completed scan observed remains **October 1, 18:08:16 UTC: zero issues; four tools and server instructions Live**. | The decision detail shows zero issues and Live definition, with no history input or held update. A rescan was requested October 2 around 13:33 UTC, but a newer completed timestamp was not observed. Do not report the request itself as a completed fresh scan. |
| Official MCP registry | **1.8.4**, title **BestPrice**, published and independently received. | [Publication workflow](https://github.com/TheBestCo/bestprice-mcp/actions/runs/36813117642) succeeded. Receiving GET at 04:02:12 UTC returned HTTP 200, version 1.8.4, active and latest; published timestamp 04:01:05 UTC. The prior 1.8.3 receiving-visibility gate is closed. |
| Public distribution and LobeHub | Metadata and verifier fixes pushed at `a5e8c32f1ce5e9bc4a7ffca5c5bed723feb7418c`; LobeHub owner update and receiving record verified. | [CI](https://github.com/TheBestCo/bestprice-mcp/actions/runs/36813117504) passed on both configured Node lines: 1,088 passed, zero failed, two environment-dependent skips out of 1,090 tests per line. The isolated installed-tarball diagnostic also passed. Locally, 1,090/1,090 repository tests and 75/75 installed tests passed. LobeHub receiving API returned validated BestPrice 1.8.4, four tools with `openWorldHint: true` and its valid three-resource portable subset. Other marketplace uptake is not inferred from repository changes. |
| ACP/CSS feed | Official merchant application **submitted; OpenAI receipt verified**. Qualified **10,000-row** CSS-backed sample plus a balanced **100-item onboarding pilot**, five items per family across twenty families. | The full sample has 406 sellers and 247 brands; the onboarding pilot has 45 sellers and 47 brands. Both have zero export-profile validation errors. The submitted notes explicitly identify BestPrice as the comparison platform, the sample as a pilot and Greece/EUR eligibility as pending. OpenAI replaced the form with its application-received confirmation. No selection decision, market approval, partner provisioning, feed upload or ingestion approval occurred. Earlier crawler limits remain documented. See [the ACP onboarding record](acp-onboarding.md) and [receipt](evidence/acp-application-submitted-2026-10-01.json). |

## October 1 hardening

LobeHub’s inferred npm artifact still advertises `bestprice-mcp` 1.2.7, distinct from the current listing version. The package is private and its declared installation paths use the current Git repository or hosted HTTP. Re-publication of the same owned repository was accepted for enrichment; completed processing and corrected artifact inference are not yet verified.

The [backend boundary audit](https://github.com/TheBestCo/bp-backend-node/blob/main/docs/agent-commerce/paranoid-audit-2026-10-01.md) records the reproduced Events, native UI and ACP defects. The public verifier also now canonicalizes both dependency-root and target paths, accepting the macOS temporary-directory alias while rejecting external SDK symlinks. These controlled reproductions are not claims of a live production incident.

The initial 1.8.4 deployment exposed two negative canary attempts: first an expected-inventory omission, then the actual legacy-card omission of cached v7. The corrected shared inventory passed on the final deployment. The negative receipts are retained; their request counts were not recorded and are not invented.

## External audit disposition

The external audit's ten calls are selected probes, not a production failure-rate estimate. Every item was checked; the [backend disposition](https://github.com/TheBestCo/bp-backend-node/blob/main/docs/agent-commerce/external-audit-2026-09-30.md) explains the implementation and limits.

| Finding | Result |
| --- | --- |
| Collective basket language | Slots and quantities survive “both,” “all three” and “everything together”; genuine unsupported products remain visible. The exact laptop/monitor case passed in production. |
| Unsupported chair basket | Finite parser-family schema corrected. An additional real-reader early clarification error was found during deployment qualification, repaired and replayed successfully in production with the complete requested slots, destination and aggregate budget. |
| Model evidence erased by UI | Destructive projection removed. The model receives the canonical bounded result, including requested follow-up facts and resolvable evidence. The fresh actual-host history follow-up returned the correct card-only minimum and median without another visible tool call. |
| Misleading recovery advice | Exact-model unmet/unverified requirements are distinguished; budget relaxation does not promise an undiscovered qualifying product. |
| Offer anomaly policy | Shared assessment labels suspicious listings for inspection; Brain excludes them from recommendation/budget proof. The €100/€300/€310 fixture is policy evidence, not a claim of live mispricing. |
| Shipping scope | Labels describe item plus published/estimated shipping. Floor delivery, installation, removal, payment and remote-area fees are not assumed included. Retrieval time is not merchant-feed freshness. More delivery-source evidence remains needed. |
| Candidate recall | Bounded-page disclosure retained. A human reference set is required before measuring recall or broadening retrieval; basket feasibility is not global optimality. |
| Accessory prominence | Requested model precedes accessories at limits 1 and 2; typed relationships are visible. Translated colour wording may conservatively yield `variant`, without certifying features. |
| Release consistency | This matrix separates source, deployment, scan, review, publication and host qualification. Public metadata paths checked; all four public catalog tools now declare `openWorldHint: true`. |
| Events lifecycle | Threshold equality, baseline, rebound/re-crossing, staleness, revocation, cancellation and concurrency have isolated SQL coverage. Genuine ChatGPT notification remains an explicit gate. |
| Discovery/adoption | Installed tool availability is recorded separately from directory discovery, automatic selection and installation. Historical Anthropic evaluation is not a new ChatGPT benchmark. |
| Telemetry attribution | Announced-host HTTP canaries remain explicitly synthetic. Resource reads, visible renders, human landings, merchant clicks and authoritative CPC charges are distinct. Historical audit calls cannot be retroactively excluded without their trace/time evidence. |

## Price-drop behavior

The monitor samples the exact grouped product’s EUR **item price**, excluding shipping. A fresh prior observation must be above the chosen threshold and the new, lower observation at or below it. The first observation establishes a baseline; repeated below-threshold observations do not repeat an alert. A rebound above the threshold rearms it. A baseline older than 24 hours cannot establish a crossing.

Each minute, the bounded producer checks at most twenty eligible products while respecting pool pressure, aborts and the whole-tick deadline. Sampling admission now uses the first half of the remaining budget so existing outbox work has time to drain. The price checkpoint and deduplicated event are committed atomically. Delivery rechecks the grant, subscription, lease and expiry before its signed callback. Pause/revocation suppress queued work; already in-flight work may complete. Sampled intermediate price changes can be missed. A callback 2xx proves acknowledgement, not ChatGPT notification processing; the historical worker field named delivered counts attempts.

## Release gates still open

1. Published-app OAuth linking was verified on November 3; actual supported-host Events creation/delivery and confirmation of applied reviewer materials remain separate. The private qualification connection has demonstrated a real accepted event and matching ChatGPT response; a separate push notification remains unverified.
2. A dedicated sample reviewer account, clean password-login qualification and confirmed private credentials. The owner agreed to provide the account; credentials stay outside chat, the ZIP and public repository.
3. Corporate privacy notice and account-deletion/retention alignment for linked Events, using the prepared [implementation facts](events-privacy-review.md). The public FAQ now documents implementation facts; its update is not a certification of the database-managed legal policy or every deletion path.
4. Clean-account discovery of the published BestPrice listing. Approval and publication completed on 2 November 2026 at <https://chatgpt.com/plugins/plugin_asdk_app_6ad82ceb86108191ac9cd6b08197aabd>.
5. Separate ACP application selection, Greece/EUR and comparison-platform approval, partner provisioning, feed ingestion/acceptance, refresh/removal, crawler access and attribution acceptance.
6. LobeHub repository enrichment and correction of its stale inferred npm artifact.

No credentials, account identifiers, callback URLs, webhook secrets, private conversation URLs or signed merchant destinations belong in this public record.
