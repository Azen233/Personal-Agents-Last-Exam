# SupperClock

SupperClock coordinates one cook, up to three dishes and a shared serving time.

## Run the App

Use Node.js 18 or 22 in a checkout of this PR. The App runs offline and uses the PALE public runtime in the same checkout. From the repository root run:

```sh
node apps/supperclock/examples/web.cjs
```

Open the private loopback link printed by the command. Mina's kitchen opens at 18:45 Pacific on 30 November 2026 with the salmon dinner in progress. Open **Plan the meal** to edit a plan, **Timeline** to inspect the ticket, **Cook** to report a start or finish, and **Cooking log** to compare plans with reports. The host remembers an existing run across restarts. Use a fresh `PALE_RUN_ID` for an independent run. `PALE_STATE_DIR` selects the persistence directory.

Pass `jo` or `ren` as the first argument to load a different kitchen. A second argument of `december` opens the 31 December replay. For example, `node apps/supperclock/examples/web.cjs jo december` opens Jo's year-end history. In a standalone package, set `PALE_RUNTIME_ROOT` to the absolute path of the public `runtime` directory.

## Reproduce the late start

The six small smoke fixtures are separate from the public recipe catalogue. In the two-burner fixture, fish has a twelve-minute step, greens take four minutes and rice is already cooking. Starting the fish at 18:53 moves the greens to 19:01 and the projected serving time to 19:05. When both dishes need the same burner, releasing it at 19:05 moves serving to 19:09. An elapsed countdown leaves the equipment occupied until the cook reports completion.

```sh
node --test apps/supperclock/tests/business.test.cjs
node apps/supperclock/examples/run.cjs
node runtime/cli.cjs verify --app apps/supperclock
node apps/supperclock/tests/history.cjs
```

The Agent interface uses four read operations and eight writes. Writes require a stable `request_id` and the current `expected_version`. The observer policy grants the reads. Infra owns seed loading, time, events and reset. `examples/load.cjs` constructs the full `env.load_seed` request, including the account binding, source manifest, explicit instant and byte-limit check. A shared world may keep its registry default of 18 November; each SupperClock baseline selects the scenario clock when Infra loads it. The App-only verifier reads [clock.json](fixtures/clock.json). [MCP tools](tools.json) · [Cook and observer policies](fixtures/policies.json)

## Revised data scope

On 14 December 2026 the author accepted the reviewer's revision to the approved plan. The public catalogue covers the menus and recipes published by Convivium, including its three sample menus as distinct records. The collection checks the live App and its repository for additional material. Published dish names, step order, durations, attention and equipment are retained, with independently written step descriptions. Additional public recipes and the nutrition or food-safety facts referenced in the catalogue have per-record sources. The seed uses fictional identities.

Private household sessions, step reports, timers and serving observations are synthetic. Source dates and retrieval dates are recorded separately. Coverage identifies the real share by kind and month, the source, local page and record totals, hashes and the seed selection rule. Each Infra load must fit within 2 MiB. Raw pages stay local. Infra loads the dinner seed with `virtual_now: 2026-11-30T18:45:00-08:00`. The standalone clock uses that same instant. [Scope agreement](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/351#issuecomment-7719395711)

## Household history

Three fictional households contribute 240 sessions across January 2025 through December 2026. The November baseline includes 230 past sessions across the households and one active dinner in Mina's kitchen. Ten additional December meals become visible in the later replay. Each binding owns its kitchen. The generator varies dinner dates, times, dish combinations, reported durations, cancellations, corrections and dropped dishes. Local timestamps preserve the applicable Pacific offset. Run `node apps/supperclock/data/build-history.cjs` to regenerate the partitions from the catalogue. The history test loads all six partitions over MCP, compares early, middle and late records, checks resource intervals and repeats the queries after reset. [Monthly counts and seed hashes](evidence/history-coverage.json) · [Import and reset receipts](evidence/history-replay.json)

## Review

The [evidence index](evidence/README.md) links the test runs, three Convivium page pairs, session-log replay, real-data report and remaining work.
