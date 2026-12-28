# Environment Track proposal

**Proposed PR title:** `[Environment Proposal] [Food & dining] SupperClock multi-dish cooking and serving-time coordination`

## 1. App and domains

- **Authors / GitHub handles (required):** [@Azen233](https://github.com/Azen233), proposal author and proposed App maintainer. Prepared with AI assistance.
- **Reference app or website / URL (required):** Convivium https://cooktime.org/
- **Primary domain (required):** Food & dining
- **Secondary domains (optional):** None

## 2. What you plan to build

**✍️ Your answer (required):** “Can we eat at seven with one cook and a single oven? Save the menu, give me a ticket I can print and tell me what to do next.” SupperClock follows [Convivium](https://cooktime.org/) from a blank meal through service. The household can also look back at what really happened. This [revision after implementation review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/351#issuecomment-8130641406) expands the three main tabs, keeps the agreed cooking-log exception and removes the additional publishers' recipes, factual panels and photographs.

| Workflow | Agent actions | Observable outcome |
| --- | --- | --- |
| Plan the meal | Load one of three samples or start empty. Name the meal and dishes, add, rename, move or remove steps, set minutes, attention, equipment and oven temperature. Set cooks, burners and ovens. | A saved copy can be loaded or deleted. A share link opens an independent copy of the meal and kitchen in an authorized browser, without the household history. |
| Work backward | Adjust the requested serving time, compare resource counts, inspect holds and warnings, then print. | The strip gives first move, elapsed time, hands-on time and serve time. The chart and ticket end at the requested time. |
| Cook | Check off current or upcoming work. Enable step alerts or keep the screen awake. | Now, Up next, Done and the serving display follow the kitchen clock. The checklist survives a reload. |
| Record a real session | Open Kitchen reports. Preview a plan, report or correct a start, extend a timer, finish a step, mark a dish ready and record serving. | The cook sees equipment use and a forecast based on observations. A cook can drop an unstarted dish or cancel the meal. The log preserves prior observations and revisions. |

**Scheduling model.** Each dish is an ordered chain. Work backward by selecting the latest outstanding deadline, then the longest step, preferring hands-on work in a tie and preserving dish order. Find the latest free interval before the successor or service. Hands-on work occupies one cook. Burners hold one pan each. Each oven holds one temperature at a time, including multiple dishes at that temperature. A gap becomes a hold. Flag missing equipment or inability to fit inside the planning day in Heads up. Keep the requested service time fixed.

**A reviewer can replay this case.** Choose Weeknight salmon dinner, remove Lemon butter and set 19:00. With one cook, four burners and one oven, the first move is 18:24. At 18:45 Roast, Trim beans and Steam off heat overlap. Rest keeps its published three minutes. Changing the burner count to zero exposes warnings. In the separate report workflow the last three uninterrupted observations of the same step, recipe revision and equipment provide a median estimate. The cook can see its evidence and override the forecast. A late report can delay physical readiness while the editor ticket retains its original target. A timer expiring never frees a pan.

**Related work.** Platewright covers recipes, substitutions, pantry state and weekly meal plans. SimmerClass handles cooking classes and enrollment. SupperClock begins when the cook has chosen dinner and owns the actual starts, equipment use and serving record for that session. [Platewright #196](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/196/files) · [SimmerClass #456](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/456)

## 3. Potential app connections

- **Internal personal apps (required):** None in v1. SupperClock owns its session timeline, timers and in-app prompts. A cook can reopen the session and recover a missed prompt directly.
- **Other apps and websites (required):** None at runtime. Recipe templates, cookware and initial observations are packaged with the App. The cook supplies physical observations. V1 sends and receives no App-to-App messages.

### Integration details

- **Operations and access (required):** The GUI and Agent MCP use the same business operations and state. The cook can read and write within the bound account. An observer has read access only. Infra alone selects the account and policy, loads history, advances time, injects events, snapshots and resets.

| Access | Proposed business operations and effects |
| --- | --- |
| Read | `supperclock.get_kitchen` lists the editor, kitchen, library, estimates, schedule and catalogue. `supperclock.get_session` returns the plan, next actions, occupancy and timer revisions. `supperclock.list_sessions` retrieves the cook's history by date and recipe. |
| Read | `supperclock.preview_plan` computes a new or revised schedule, its inputs and differences. Discarding a preview leaves the saved plan intact. |
| Write | `supperclock.edit_meal` replaces the draft and kitchen, selects a sample, saves, loads or deletes a copy, checks a step or toggles alerts. |
| Write | `supperclock.confirm_plan` rechecks the preview inputs and saves a session or revision. `supperclock.report_step` records a start, correction or finish with its source. |
| Write | `supperclock.extend_timer` moves the due time and increments its revision. `supperclock.acknowledge_timer` dismisses the current prompt. |
| Write | `supperclock.drop_dish` removes an unstarted dish. `supperclock.cancel_session` closes reminders. `supperclock.mark_ready` records readiness after the final step. `supperclock.record_serving` records service and closes a fully served meal. |

- **State and lifecycle (required):** Isolate each App, run and account. A write carries a retry-stable `request_id` and the observed `expected_version` (epoch and revision). An exact retry returns the original receipt with `duplicate: true`. Changed arguments under the same committed ID return `idempotency_conflict`. A fresh write against an old version returns `stale_version` and the current version. Re-read and preview again before confirming. Check prerequisites, the cook and all equipment in one commit. Two simultaneous starts on one burner yield one occupant. Keep the original observation when correcting a start and replace the timer's due time. Reject future or inconsistent reports with the affected step and time.

  The reset boundary is `reset_scope: app_instance`. `env.reset` restores the loaded baseline data, resources and virtual clock in a new epoch, clears prior receipts and audit history, and leaves other Apps and runs alone. The Core response identifies the App as `supperclock`. Save `env.snapshot` before reset for comparison. It copies state for inspection only. Reproducing a session requires loading its seed and binding and replaying the recorded actions and events.

- **Events and notifications (required):** Tasks select timing. Infra submits each example below through `env.apply_event` with the current version. A cook report records the actual start and creates a timer. A change to a free burner removes it from future allocations and flags affected plans for review. A current due event creates one in-app prompt identifying the dish, step, timer and revision. Obsolete revisions are recorded as superseded. Replaying an event ID has one effect, and a distinct event for an already alerted timer revision produces no second prompt.

```json
[
  {"event_id":"e1","at":"2026-11-30T18:53:00-08:00","operation":"cook.step_reported","payload":{"session_id":"dinner-7","step_id":"steam-fish","state":"started","observed_at":"2026-11-30T18:53:00-08:00","report_id":"r1"}},
  {"event_id":"e2","at":"2026-11-30T18:54:00-08:00","operation":"equipment.availability_changed","payload":{"equipment_id":"burner-b","available":false}},
  {"event_id":"e3","at":"2026-11-30T19:05:00-08:00","operation":"timer.due","payload":{"session_id":"dinner-7","timer_id":"dinner-7-steam-fish","revision":1}}
]
```

  Here `e2` exercises the one-burner variation. Omit it for the two-burner replay. Infra can inspect timer due times in a snapshot. Reads derive elapsed time from `ctx.virtual_now`. Infra delivers timer events. The open Cook page also checks the virtual clock for upcoming steps and shows alerts in the App and, with permission, through the browser. Clock changes do not confirm physical completion.

- **Shared data and dependencies (required):** Each of three households has its own cook, account, kitchen and seed. The task selects the matching `fixtures/binding.json` and seed through a trusted assembly or `env.load_seed`. For example, the `accounts` entry for `app_id: supperclock` and `account_id: sc-mina` points through `owner_person_id` to `person-mina` in `people`. Its sessions carry that account and cook ID. Reject mismatched owners and cross-account references. An observer policy on that account grants only reads. Recipes, steps, equipment, sessions and timers have stable IDs in UTF-8 JSON. [Binding example](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/40393ae0b3678ed39435542f184b6b4c48c08ea4/examples/apps/lyra/fixtures/binding.json)

  Use the PALE Core and Web Host. The App runs locally. History navigation, reloads and direct routes recover the selected view and authoritative state. Browser sharing requires a valid Host session in the receiving browser. Clipboard, printing, system notifications and screen wake are browser capabilities.

## 4. Construction plan and effort

**✍️ Work breakdown (required):**

| Workstream | Planned work and scale | Deliverable / quality check | Effort (person-days) |
| --- | --- | --- | ---: |
| Web / app construction | Three main tabs, editor, library, sharing, backward scheduler, printing and personal log | Replay saves, holds, corrections, cancellation and service | 6 |
| Data and image collection | Inspect the entire three-menu catalogue and its source edition | Match all 33 step names and attributes. No recipe imagery | 1 |
| Synthetic data and assets | Three household histories and separate smoke fixtures | Chronology, ownership, isolation and monthly counts | 1.5 |
| App integrations | Core, Agent MCP, Infra and Web Host | Cross-check writes and replay after reset | 1 |
| Reference capture and layout measurement | Match page states in fresh browsers | Nine screenshot pairs and measured differences | 1.5 |
| Validation and reset | Exercise business and runtime contracts, permissions and browser controls | Reproducible test results and remaining work | 2 |

### Web / app construction and comparison pairs

Use the original SupperClock visual design. Compare [Convivium](https://cooktime.org/) at 1440 × 900 in Los Angeles time on 30 November 2026 at 18:45. Use a three-dish salmon dinner for 19:00 unless the row specifies a different state.

| Page and pair | Convivium business screen and state to capture | SupperClock counterpart |
| --- | --- | --- |
| Plan | Plan the meal with three editable dishes | `/plan` |
| Library | Save and load Salmon dinner | `/plan` with a saved row |
| Empty | Remove every dish | `/plan` with a blank editor |
| Shared | Open the copied link, see import notice and fresh target | `/timeline` after fragment import |
| Timeline | First move, resource lanes, holds and ticket | `/timeline` with Print |
| Holds | Full four-dish sample with zero burners | `/timeline` with Heads up |
| Cook | Three active steps and next actions | `/cook` |
| Checked | Mark the first active step done | `/cook` with updated counts |
| Served | Set service to 18:40 | `/cook` after service |
| Household log and reports | N/A under the agreed exception. Convivium has no observation archive | `/log`, `/log/:id` and session-specific Plan, Timeline and Cook routes. Verify by GUI and MCP replay |

### Dataset and replay

**Real source material.** Preserve [the source edition](https://github.com/bell-kevin/convivium/blob/f0f0b1ed15a9ecf4b0572ecd68277a955bf7736d/src/lib/samples.ts) under AGPL-3.0-only. Select all three public menus, all 13 dish occurrences and all 33 steps. Preserve names, order, durations, attention, equipment and temperatures. Keep local appliance assignments and holding preferences separately identifiable. Each collected record has a source label. The default fixture contains every collected item. No outside recipes, nutritional or temperature reference panels, photographs or image assets are needed.

**Coverage and virtual time.** Three synthetic households have 240 past sessions from January 2025 to December 2026. Use the November clock for the 230 available sessions and a separate December replay for the final ten. The shared registry can start earlier, so the default fixture has an earlier history subset. No real household logs are collected. Private saves, shared drafts and reports are simulated.

**Coverage evidence.** Supply source hashes, per-record provenance, counts by kind and month, generator seed, chronological checks and six account/clock loads through Infra. Measure the full serialized request against 2 MiB. Verify early, middle and late examples again after reset.

- **Milestones, owners and dependencies (required):** @Azen233 owns collection, implementation, tests and same-PR delivery. The first implementation was submitted at `0c55e1c`. This revision follows the implementation review, with evidence for the expanded scope on the new head.
- **Resources and total effort (required):** 13 person-days, one laptop, Node.js 18 or 22, Chrome and Python Playwright. Each household load fits within 2 MiB. No paid services or media bundle.
- **Scope boundary and open questions (required):** The editor supports up to 24 dishes and 128 steps, 1–6 cooks, 0–8 burners and 0–3 ovens. The separate observed-session workflow covers one cook and up to three catalogue dishes with named resources. Checklist completion is independent of a physical cook report. The cook judges doneness and controls appliances.
- **License and external dependencies (required):** Independent App code and simulated histories follow the repository MIT license. The published sample data and attributed source extracts retain AGPL-3.0-only with license and source links. Reference screenshots are review evidence only. No upstream UI code or third-party photographs are bundled.
