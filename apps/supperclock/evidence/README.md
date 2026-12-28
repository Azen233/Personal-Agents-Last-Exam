# SupperClock implementation evidence

[Start the App](../README.md) · [Revised proposal](../../../proposals/environment/supperclock.md) · [Review request](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/351#issuecomment-8130641406)

| Check | Result | Evidence |
| --- | --- | --- |
| Reference functions | Nine matched desktop pairs, 0.88 mean, 0.50 pass mark. Includes empty, saved, shared, zero burners, checked and served states. | [Pairs and differences](layout/README.md) · [HTML](layout/report/index.html) |
| Standard registry | No household import required. The browser opens the complete catalogue. MCP and browser share the editor checklist and clock. | [Default run](browser/default.json) · [First screen](browser/07-default.jpg) |
| Personal history and timers | Nine browser scenarios, including mobile, observer denial, correcting a start, serving and stale writes. | [Route replay](browser/README.md) · [Receipts](browser/interaction.json) · [Log](browser/log-replay.json) |
| Catalogue | All 3 public menus, 13 dishes and 33 ordered steps. Original names, times, resources and attention. Zero photos. | [Selection](data/README.md) · [Official report](data/real-data-report.md) · [Labels](data/labels.json) |
| Private data | 240 fictional historical sessions, 1,187 observations, 448 servings, 35 corrections. Six isolated November and year-end loads and resets. Largest complete load 258,875 bytes. | [Coverage](history-coverage.json) · [Replay](history-replay.json) |
| Business and Core | 11 business tests, 38 package checks, matching stdio MCP results. Runtime suite passed all 22 stages on both Linux versions. | [Verification](verification.json) · [MCP](mcp.json) · [Original approved runtime](runtime-approved.json) · [Node 18](runtime-v18.20.8.json) · [Node 22](runtime-v22.23.5.json) |

## Reproduce from the repository root

Use Node 18.20.8 or 22.23.5, the public runtime and the env-real-data and gui-layout-compare scripts from main at `43bb3f3ab2cf2c48863205ce97470c325d1ab6ca`. A standalone checkout can set `PALE_RUNTIME_ROOT` and `PALE_LAYOUT_SKILL` to the runtime and comparison scripts directories. The layout run requires desktop Chrome, Node and Python Playwright and access to the public reference site. The optional approved-runtime replay uses Git objects at `40393ae0`.

```sh
node --test apps/supperclock/tests/business.test.cjs
node apps/supperclock/examples/run.cjs
node runtime/cli.cjs verify --app apps/supperclock
node apps/supperclock/tests/mcp.cjs
node apps/supperclock/tests/history.cjs
node runtime/tests/run.cjs
python apps/supperclock/tests/verify_approved.py
python skills/env/skills/env-real-data/scripts/check_real_data.py --app apps/supperclock
node apps/supperclock/scripts/run_browser.cjs default
node apps/supperclock/scripts/run_browser.cjs interaction
node apps/supperclock/scripts/run_browser.cjs layout
```

## Remaining work and limits

- No pending App-to-App integrations. The reviewer still needs to assess the revised scope, data provenance and visual differences.
- The meal checklist and the physical observation log are separate. A custom draft does not become a named-equipment session automatically. The extra report flow supports three catalogue dishes and one cook. The editor supports the full five-dish sample and larger custom menus.
- A share link needs a valid local Host session. Screen wake and native alerts depend on browser permissions. Alerts run with Cook open. Print was tested through browser invocation and PDF rendering. Hardware printing, background push and remote deployment were not tested.
