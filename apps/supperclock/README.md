# SupperClock

Plan a menu backward from one serving time. Follow the ticket in Cook, save a copy for next time or review actual kitchen reports. This revision of [PR 351](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/351#issuecomment-8130641406) covers the full Convivium editor, library, sharing, printing and cooking controls, with SupperClock's timing history and reports.

## Run the App

Use Node.js 18 or 22 in a checkout of this PR. The App runs offline and uses the PALE public runtime in the same checkout. From the repository root run:

```sh
node apps/supperclock/examples/web.cjs
```

Open the private loopback link printed by the command. Mina's kitchen opens on **Plan the meal** at 18:45 Pacific on 30 November 2026. The host remembers an existing run across restarts. Use a fresh `PALE_RUN_ID` for an independent run. `PALE_STATE_DIR` selects the persistence directory.

Pass `jo` or `ren` as the first argument to load a different kitchen. A second argument of `december` opens the 31 December replay. For example, `node apps/supperclock/examples/web.cjs jo december` opens Jo's year-end history. In a standalone package, set `PALE_RUNTIME_ROOT` to the absolute path of the public `runtime` directory.

## Walk through dinner

1. Open `/` or `/plan`. Pick Weeknight salmon dinner, remove Lemon butter and set 19:00. Edit dish and step names, attention, minutes, equipment, temperature and order. Set one cook, four burners and one oven. The last matching uninterrupted observations appear under **Timing history**. The published three-minute Rest remains three minutes.
2. Save a copy, change the meal name and load the saved row. The library holds the latest 30 saves. Choose a dish from a sample or household save. **Copy share link** puts a versioned meal and kitchen in a URL fragment. Anyone with that link can read the embedded content. Use fictional data. Open it in a browser already signed into the same Host. Opening replaces the draft, preserves the library and selects a new target 90 minutes ahead, rounded up to five minutes. No access token, timers or account history travels in the link.
3. Set 19:00 again. **Timeline** shows the 18:24 first move, a 36-minute plan, 23 minutes of active work, resource lanes, holds and a printable ticket. Try zero burners to see **Heads up**. The planner flags missing equipment and placements exceeding its 24-hour search window. Its ticket always ends at the requested time.
4. In **Cook**, check off tasks. The PALE clock drives the countdown, progress and step alerts. An open visible Cook tab polls for changes. Notifications use the browser if allowed, with an in-page alert. Screen wake requires browser support and permission. At the target the checklist shows service. The cook still determines whether a dish is physically ready.
5. Open **Kitchen reports** or **Cooking log** for the separate observed-session workflow. Use the active Salmon dinner to correct starts, extend timers, review equipment, confirm readiness, serve or cancel. These reports retain the cook's actual times and show how late work affects the forecast. Return with **Meal editor**. The editor supports 24 dishes and 128 steps, 1–6 cooks, 0–8 burners and 0–3 ovens. Physical reports support one cook and up to three catalogue dishes. Custom editor drafts and checkmarks do not create appliance events or physical reports.

## Reproduce the late start

The six small smoke fixtures are separate from the public recipe catalogue. In the two-burner fixture, fish has a twelve-minute step, greens take four minutes and rice is already cooking. Starting the fish at 18:53 moves the greens to 19:01 and the projected serving time to 19:05. When both dishes need the same burner, releasing it at 19:05 moves serving to 19:09. An elapsed countdown leaves the equipment occupied until the cook reports completion.

```sh
node --test apps/supperclock/tests/business.test.cjs
node apps/supperclock/examples/run.cjs
node runtime/cli.cjs verify --app apps/supperclock
node apps/supperclock/tests/history.cjs
```

The Agent interface uses four read operations and nine writes. Writes require a stable `request_id` and the current `expected_version`. Use `supperclock.get_kitchen` for the workspace and `supperclock.edit_meal` for editor, save, load, delete, sample, check and alert actions. The observer policy grants the reads. Infra owns seed loading, time, events and reset. `examples/load.cjs` constructs the full `env.load_seed` request, including the account binding, source manifest, explicit instant and byte-limit check. A shared world may keep its registry default of 18 November; each SupperClock baseline selects the scenario clock when Infra loads it. The App-only verifier reads [clock.json](fixtures/clock.json). [MCP tools](tools.json) · [Cook and observer policies](fixtures/policies.json)

## Revised data scope

[Convivium](https://cooktime.org/) publishes three complete sample meals. The [default registry seed](fixtures/default.json) includes all three menus, 13 dish occurrences and 33 original steps with their published names, minutes, attention, equipment and oven temperatures. The extra sites' recipes, nutrition and reference panels, photographs and credits page were removed. No remote requests are needed to cook. The public catalogue is a separate, attributed data collection from [Convivium contributors](https://github.com/bell-kevin/convivium/blob/f0f0b1ed15a9ecf4b0572ecd68277a955bf7736d/src/lib/samples.ts) under [AGPL-3.0-only](web/public/AGPL-3.0.txt). [Extraction](evidence/data/build_catalog.py) preserves the published data, adding local appliance assignments and holding preferences. Independently written App code and synthetic histories use the repository MIT license.

The standard Host and verifier open the full catalogue without loading a household first. The default fixture limits prior history for the shared 18 November registry. `examples/web.cjs` loads the chosen household's history at the explicit November or December instant. The latest eligible multi-dish dinner supplies the initial saved copy. Household identities, saves, shares, reports and corrections are synthetic. Across three households 230 historical sessions are visible at the November clock and 240 at year end. All six complete seed requests fit within 2 MiB.

[Dataset manifest](contribution/dataset.json) · [Selection and monthly coverage](evidence/data/README.md) · [Reproduction, checks and remaining work](evidence/README.md)
