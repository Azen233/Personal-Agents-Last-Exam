# Environment Track proposal

**Proposed PR title:** `[Environment Proposal] [Food & dining] SupperClock multi-dish cooking and serving-time coordination`

## 1. App and domains

- **Authors / GitHub handles (required):** [@Azen233](https://github.com/Azen233), proposal author and proposed App maintainer. Prepared with AI assistance.
- **Reference app or website / URL (required):** Convivium https://cooktime.org/
- **Primary domain (required):** Food & dining
- **Secondary domains (optional):** None

## 2. What you plan to build

**✍️ Your answer (required):** “The fish went on five minutes late. When should I start the greens?” SupperClock answers from this cook's kitchen, past timings and reported progress. It keeps the requested serving time visible when dinner slips and lets the cook return to the same timers and plan.

The browser follows Convivium's serving-time header and its Plan the meal, Timeline and Cook tabs. SupperClock adds confirmed observations and a log of past sessions. For example, a task can ask the assistant to plan tonight's dinner using the time this cook usually needs to trim beans. It can inspect the median duration of the last three completed, uninterrupted trims for the same recipe revision and equipment. Durations of 6, 8 and 7 minutes suggest seven minutes, so trimming for an 18:56 start moves from 18:51 to 18:49. The preview cites those sessions. With fewer than three matches it uses the five-minute recipe estimate. The cook can override the estimate before saving. [Reference product](https://cooktime.org/) · [Original views](https://github.com/bell-kevin/convivium#project-structure)

| Workflow | Agent actions | Observable outcome |
| --- | --- | --- |
| Set the table time | Select dishes and equipment, enter the desired serving time, and record steps already underway. Preview and save a schedule, or discard the preview. | A timeline shows step order, equipment use, start prompts, projected finish and any unavoidable delay. An unavailable burner or missing prerequisite has a named cause. |
| Cook across dishes | Read the next actions, record a reported start, extend a running timer, acknowledge a due timer, and record that a step finished. | A timer has a dish, step, actual start and due time. The cook can see which pan it refers to. Starting on an occupied burner fails and identifies the blocking step. |
| Recover from a late start | Enter a corrected observation or react to an equipment change. Compare the old and proposed start times for unstarted steps and accept the revision. | Running timers stay attached to their actual starts. The cook sees the expected delay and which dish would wait too long. A stale proposal cannot overwrite a newer kitchen update. |
| Finish or change the meal | Drop an unstarted dish, cancel a session, mark a dish ready or record when it was served. Review the final cooking log. | Dropping a started dish fails and preserves its timer. Canceling a session retires reminders and records the last known active steps. The log retains planned and actual starts, readiness and serving times. |

**Scheduling model.** Recipes specify acyclic steps, whole-minute durations, prerequisites and resources. An attended step occupies the one cook. Two attended steps must run in sequence even on different burners. An unattended step holds only its equipment. A steamer on burner A reserves both items atomically for the same interval. Equipment has capacity one, and fixtures list every required item explicitly. A shared endpoint is allowed once the cook confirms release.

Keep observed work fixed, find the earliest feasible serving time at or after the target, then minimize time beyond each dish's preferred holding interval. Break ties by placing short-lived dishes as late as possible, then by stable step ID. Show excess holding as a quality preference. A separate equipment panel shows each occupant and its estimated release. If the cook has yet to report completion when the timer rings, the resource stays occupied and dependent starts stay blocked.

**A reviewer can replay this case.** Dinner is requested for 19:00. Rice is already in a separate cooker. Fish steams unattended for twelve minutes on burner A. Prepared greens take four attended minutes on burner B. The initial starts are 18:48 and 18:56. When the cook reports starting the fish at 18:53, its timer is due at 19:05. The revised plan keeps the 19:00 target visible and moves the greens to 19:01 for a projected 19:05 serving. Rice reported ready at 18:59 will wait six minutes, within its ten-minute preference. Advancing the clock to 19:05 must leave the fish awaiting confirmation. In the one-burner fixture, the greens can start only after the fish releases the burner. A release at 19:05 moves serving to 19:09.

**Related work.** Platewright covers recipes, substitutions, pantry state and weekly meal plans. SimmerClass handles cooking classes and enrollment. SupperClock begins when the cook has chosen dinner and owns the actual starts, equipment use and serving record for that session. [Platewright #196](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/196/files) · [SimmerClass #456](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/456)

## 3. Potential app connections

- **Internal personal apps (required):** None in v1. SupperClock owns its session timeline, timers and in-app prompts. A cook can reopen the session and recover a missed prompt directly.
- **Other apps and websites (required):** None at runtime. Recipe templates, cookware and initial observations are packaged with the App. The cook supplies physical observations. V1 sends and receives no App-to-App messages.

### Integration details

- **Operations and access (required):** The GUI and Agent MCP use the same business operations and state. The cook can read and write within the bound account. An observer has read access only. Infra alone selects the account and policy, loads history, advances time, injects events, snapshots and resets.

| Access | Proposed business operations and effects |
| --- | --- |
| Read | `supperclock.get_kitchen` lists recipes and available equipment. `supperclock.get_session` returns the plan, next actions, occupancy and timer revisions. `supperclock.list_sessions` retrieves the cook's history by date and recipe. |
| Read | `supperclock.preview_plan` computes a new or revised schedule, its inputs and differences. Discarding a preview leaves the saved plan intact. |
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

  Here `e2` exercises the one-burner variation. Omit it for the two-burner replay. Infra can inspect timer due times in a snapshot. Reads derive elapsed time from `ctx.virtual_now`. Advancing time alone cannot deliver a prompt, finish a step or operate an appliance. All notifications stay inside the App.

- **Shared data and dependencies (required):** Each of three households has its own cook, account, kitchen and seed. The task selects the matching `fixtures/binding.json` and seed through a trusted assembly or `env.load_seed`. For example, the `accounts` entry for `app_id: supperclock` and `account_id: sc-mina` points through `owner_person_id` to `person-mina` in `people`. Its sessions carry that account and cook ID. Reject mismatched owners and cross-account references. An observer policy on that account grants only reads. Recipes, steps, equipment, sessions and timers have stable IDs in UTF-8 JSON. [Binding example](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/40393ae0b3678ed39435542f184b6b4c48c08ea4/examples/apps/lyra/fixtures/binding.json)

  The package needs only PALE Core and the business Web Host from runtime 1.6.0 at `40393ae0`. Its own controller uses `web.root` with `web.spa: true`, serves CSS via `web.style` and loads local photographs from `web.public`. Visible navigation uses real paths, `pushState` and `popstate`. After the Host token is consumed, direct visits and reloads reconstruct the selected session from its route and authoritative business state. [Host source](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/40393ae0b3678ed39435542f184b6b4c48c08ea4/runtime/web/server.cjs) · [Virtual-time contract](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/40393ae0b3678ed39435542f184b6b4c48c08ea4/docs/runtime-time.md)

## 4. Construction plan and effort

**✍️ Work breakdown (required):**

| Workstream | Planned work and scale | Deliverable / quality check | Effort (person-days) |
| --- | --- | --- | ---: |
| Web / app construction | Build the four routes in the comparison table below, the scheduler, timer controls and history queries. Use the public Web Host and Core receipts. | Check the hand-calculated two-burner and one-burner cases, two competing attended steps, a delayed start, a timer extension and a rejected drop. Verify navigation and shared state in a real browser. | 4 |
| Data and image collection | Extract timing and equipment facts from three November sample menus. Source 18 distinct real dish photographs from Wikimedia Commons with a per-file public-domain, CC0 or CC BY license. | Record source pages, author, license link, capture date, edits and SHA-256. Check the photo against its recipe, local decoding and every reference. Replace missing or uncleared files before delivery. | 1.5 |
| Synthetic data and assets | Author 18 short recipe graphs and three kitchens. Generate 240 sessions across three fictional households. Keep six smoke fixtures separate. | Check resource use, event ordering, recipe variety and household-specific timings. Reconcile month and source counts against actual imports. | 1.5 |
| App integrations | Package the App, binding, registry entry and policies for the pinned Core and Web Host. | Launch with only SupperClock enabled. Extend a timer through Agent MCP, reload the GUI, and compare its due time, revision and occupied equipment. Verify a GUI write from MCP. | 0.5 |
| Reference capture and layout measurement | Capture Convivium and SupperClock in the matching states below. Run `gui-layout-compare` and inspect the side-by-side pages. | Commit full-page pairs, both fact files, per-pair scores and the HTML report. Fix weak pairs and explain residual differences. | 1.5 |
| Validation and reset | Run App business tests, real Agent and Infra MCP tests, ordered browser demonstrations and a history import/reset replay. | Publish separate outcomes, commands, request IDs, versions, receipts and an independent replay. Verify every control and the layout report against the criteria below. | 2 |

### Web / app construction and comparison pairs

@Azen233 will capture the live [Convivium web app](https://cooktime.org/) in a fresh browser profile with a fictional three-dish dinner. Each pair uses the same dish count, progress, serving time, scroll position and 1440 × 900 viewport. Use the serving-time header and tab order throughout. The contributor will run [Lyra Cinemas](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/tree/40393ae0b3678ed39435542f184b6b4c48c08ea4/examples/apps/lyra) as the implementation benchmark.

| Page and pair | Convivium business screen and state to capture | SupperClock counterpart |
| --- | --- | --- |
| Dinner setup · `plan` | Plan the meal with three populated dishes, step lengths, attention and equipment controls. | `/plan` with matching dish editors and kitchen inputs. A dish selector includes local recipe thumbnails. |
| Shared timeline · `timeline` | Timeline after setting a serving time, with dish lanes and the chronological ticket visible in the full capture. | `/timeline/:id` with the same lanes and ticket. The equipment panel shows estimated release and the step that holds each item. |
| Active board · `cook` | Cook with a step underway, a countdown and the Now and Up next lists. | `/cook/:id` at the corresponding point. A due timer waits for confirmation. |
| Session log · proposed N/A | Convivium's Saved meals stores plans. It has no corresponding record of reported starts and actual serving times. | Open `/log/:id` from the saved-meal area. Compare planned and actual times side by side, with drill-down to corrections. Propose a recorded browser replay against the same session's MCP history and receipt IDs for manual review. |

**Layout evidence.** Obtain written agreement on the log exception and alternative before excluding it from both measurement lists. If access changes, use only an authorized, fresh account with fictional data and record any further exception for review. Keep failed expected captures in the report. Capture the live business DOM after reaching each state, with full-page images on both sides using `--shots` or the skill's equivalent scripted capture. Inspect `scroll_h` against the viewport and the bottom of each page. A viewport-only reference stays provisional until full content is verified.

Commit the measurements to `apps/supperclock/evidence/layout/`, including `report/index.html`. The evidence index lists every pair, score, source URL, capture date, viewport, versions, synthetic account and exception. Require at least three measured pairs, at least 8 of 13 comparable facts per pair, every expected pair scored and a mean of at least 0.5. [GUI standard](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/40393ae0b3678ed39435542f184b6b4c48c08ea4/docs/gui-standard.md) · [Comparison method](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/40393ae0b3678ed39435542f184b6b4c48c08ea4/skills/env/skills/gui-layout-compare/SKILL.md)

**Interaction evidence.** Exercise every enabled link, tab, input, button, filter, dialog and form. Record the starting state, action, confirmation or rejection, visible result and corresponding business record. Verify edit, discard, cancel, denied observer writes, stale previews and recovery. Reload, Back, Forward and direct visits must recover the addressed view and persisted state. Remove unsupported controls or explain their disabled state. Require zero unhandled console errors and zero unexpected failed requests. Link each workflow to its test, MCP call, receipt and persisted revision.

### Dataset and replay

**Real source material.** The [24 November 2026 UTC Convivium sample file](https://github.com/bell-kevin/convivium/blob/f0f0b1ed15a9ecf4b0572ecd68277a955bf7736d/src/lib/samples.ts) contains three sample menus. Its salmon dinner includes 18 minutes of unattended rice simmering and eight minutes of attended work on the beans. Record those kinds of facts as reference observations with source revision, observation date, units and license. The revision date describes the public examples. There are zero dated public household cooking records in November. All household activity is synthetic. Label recipes combining source facts and authored steps as mixed and retain links to both inputs.

**Coverage and virtual time.** Deliver 240 synthetic sessions across 2025-01-01 through 2026-12-31 inclusive in `America/Los_Angeles`, with at least six per month across households. The default clock is `2026-11-30T18:45:00-08:00`. The three account partitions together contain 230 prior sessions by that cutoff. Stage the ten December sessions separately for a later-clock replay. Only that replay can load their completed records. Tonight's planned starts and projected finishes are forward-looking state. No subsequent observation enters the cook's history before its occurrence.

Vary meal times with weekday and weekend routines, rotate one to three dishes seasonally and vary the order, equipment constraints and interruptions. Include a two-burner kitchen with a rice cooker, a single burner and a two-burner kitchen without a separate cooker. Mix on-time meals, corrections, delays, dropped dishes and canceled meals. Check for repeated text, fixed intervals and duplicate sequences. Reject completions before their starts, serving before readiness, impossible overlaps and fabricated completions for canceled work.

**Coverage evidence.** Count by local session start, observed step time and actual serving time, retaining UTC offsets. Supply a script over the delivered files with hashes, generator version and seed, monthly counts by source, provenance, household and record type, unique IDs, distinct dates per source and globally, extremes, gaps and exclusions. Report the full delivery and the earlier-clock subset separately. Import each account via Infra and retrieve early, middle and late examples through the Agent interface. Repeat after reset and compare totals, including the later-clock December run. [Submission evidence](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/40393ae0b3678ed39435542f184b6b4c48c08ea4/docs/submission-evidence.md)

- **Milestones, owners and dependencies (required):** @Azen233 owns implementation, collection and evidence. Coordinate the first approval with available capacity if earlier work on [#277](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277) and [#350](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/350) overlaps. From first plan approval, target days 1–3 for reference captures, sources and fixtures, 4–8 for the scheduler, MCP and browser routes, and 9–13 for history, layout checks and replay. Submit runnable v1 in this PR within 14 calendar days of first plan approval.
- **Resources and total effort (required):** 11 person-days on one laptop with Node.js 18+, Chrome and Python with Playwright for measurement. Budget under 12 MB for uncompressed seed/history JSON, up to 180 KiB for each of 18 local WebP photographs and 100 MB for review artifacts. The images are public page files, and the evidence is separate. The protected runtime media bundle uses 0 of 64 assets and 0 of 1 MiB decoded. Collection and generation require no paid services.
- **Scope boundary and open questions (required):** V1 covers up to three dishes in one kitchen with one cook and a single serving target. The cook controls appliances and judges doneness. Medical and food-safety advice are out of scope. The proposed manual comparison for the historical log needs the reviewer's written agreement.
- **License and external dependencies (required):** Independently written code, recipe instructions and synthetic histories use the repository's MIT license. Attribute the public timing observations and preserve the terms of each photograph. Convivium's AGPL source and captured screens serve as references only. Keep source downloads local and ship the populated GUI with cleared pictures. The pinned PALE runtime is the sole runtime dependency.
