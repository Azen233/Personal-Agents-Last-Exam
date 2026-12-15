# SupperClock v1 evidence

Start in the [App README](../README.md) for the offline browser launch and the [approved design](../../../proposals/environment/supperclock.md) for the worked dinner. The reviewer approved the session-log exception and requested the revised data scope before collection. [Review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/351#issuecomment-7691236967) · [Author's confirmation](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/351#issuecomment-7719395711)

## Follow one dinner

| Action | What to check | Evidence |
| --- | --- | --- |
| Preview a three-dish meal | In a two-burner kitchen the planned starts are 18:48 for fish and 18:56 for greens. Another cook's timing history cannot change those estimates. The same cook's last three uninterrupted observations can change the next plan. | [Business tests](../tests/business.test.cjs) |
| Report a late start | The fish starts at 18:53, moves its timer to 19:05 and moves the greens to 19:01. The original 19:00 target stays visible. | [Real Agent and Infra transactions](mcp.json) |
| Hold or free a burner | Advancing time and acknowledging a prompt leave the burner occupied. A cook report frees it. In the single-burner replay, the meal reaches the table at 19:09. A repeated event has one effect. | [Replay driver](../tests/mcp.cjs) · [MCP receipts](mcp.json) |
| Check the same state in the browser | A timer extension made through a separate Agent connection appears after reload. A browser write is then read through MCP. The log keeps the planned start, actual report and correction. | [Browser replay](browser/interaction.json) · [Log receipt](browser/log-replay.json) |
| Change households and reset | Six real Infra loads select the kitchen, policy and clock. Early, middle and late queries return the same records after reset. December sessions are visible only in the later replay. | [Replay results](history-replay.json) · [Monthly counts and seed hashes](history-coverage.json) |

## Data

The three public Convivium menus contain 13 dish entries and 33 steps. Five supplemental recipes bring the catalogue to 18. The 53 reference facts include the published steps, 13 preparation or cooking ranges, four nutrition entries and three food-safety entries. The checker distinguishes published facts from recipe graphs with authored simulation fields. Each of the 18 local photographs has a source, creator, licence, transformation and digest. [Coverage by kind and month](data/real-data-report.md) · [Visual data report](data/real-data-report.html) · [Record kinds](data/record-kinds.md) · [Per-file photo credits](data/photographs.json)

All 240 historical cooking sessions, 1,372 step observations, 465 serving records and 39 corrections are simulated. They span 24 months and three fictional households. The default clock admits 230 historical sessions. Each actual Infra request includes its full provenance bundle and fits under 2 MiB. The replay result records the measured bytes for each household. [Source manifest](../contribution/dataset.json) · [Local collection, selection and leak scan](data/real-data.json) · [Record labels](data/labels.json)

## Browser evidence

The three measured pages use a 1440 × 900 browser, a 19:00 target and the same salmon, rice and green beans. On Convivium, each page is a tab reached from its public home page. SupperClock uses separate URLs. The comparison includes full-page captures, the official fact files, and per-page differences. The log uses its agreed separate replay. [Comparison notes](layout/README.md) · [Official layout report](layout/report/index.html) · [Scores in plain text](layout/layout-compare.txt) · [Original site](https://cooktime.org/)

## Reproduce

Run these commands from the repository root. The cooking tests and App verification need Node.js. The browser runs require the repository's Playwright installation, desktop Chrome, and Python Playwright for layout capture.

```sh
node --test apps/supperclock/tests/business.test.cjs
node apps/supperclock/examples/run.cjs
node apps/supperclock/tests/mcp.cjs
node apps/supperclock/tests/history.cjs
node runtime/cli.cjs verify --app apps/supperclock
node apps/supperclock/scripts/run_browser.cjs interaction
python apps/supperclock/scripts/capture_layout.py reference
node apps/supperclock/scripts/run_browser.cjs layout
python skills/env/skills/env-real-data/scripts/check_real_data.py --app apps/supperclock
```

The unchanged official public runtime passed all 22 stages on Linux under each recorded Node version. The App-specific verifier passed 38 checks, including running the standalone tests and example with the package isolated from its checkout. The runtime tree also matches the approved November pin, verified against all 166 Git blob hashes. [Linux Node 18 suite](runtime-v18.20.8.json) · [Linux Node 22 suite](runtime-v22.23.5.json) · [Package runs](verification.json) · [Approved runtime verification](runtime-approved.json)

## Remaining review

The historical log has no Convivium counterpart. Its recorded replay and the by-eye differences for the other pages are ready for human review. A timer expires in the App; physical completion, readiness and service require cook observations. The acquisition report keeps the local raw material private and publishes the row hashes, selection, licensed transformed assets and three source-to-record examples. Final acceptance belongs to a PALE maintainer.
