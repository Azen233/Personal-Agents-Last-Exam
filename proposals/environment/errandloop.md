# Environment Track proposal

**Proposed PR title:** `[Environment Proposal] [Travel & commuting] ErrandLoop after-work errands and multi-stop route changes`

## 1. App and domains

- **Authors / GitHub handles (required):** [@Azen233](https://github.com/Azen233), proposal author and proposed App maintainer. Prepared with AI assistance.
- **Reference app or website / URL (required):** Google Maps https://www.google.com/maps/dir/
- **Primary domain (required):** Travel & commuting
- **Secondary domains (optional):** None

## 2. What you plan to build

**✍️ Your answer (required):** ErrandLoop is a small route planner for a person driving home with several things to do. A shopper can give the assistant a tailor's closing time, a cake pickup window and a request to buy ice cream last. The assistant can compare stop orders, save one, then revise the unfinished part of the trip when a shop sends a delay. The traveler can open the trip later and see what still needs doing and why the route changed.

The Google Maps driving directions page puts an editable list of destinations beside a map. ErrandLoop adds pickup windows, time at each counter and a record of what the driver actually collected. [Google Maps Directions](https://www.google.com/maps/dir/) · [Example Seattle drive with two intermediate stops](https://www.google.com/maps/dir/?api=1&origin=Seattle+Center%2C+Seattle%2C+WA&destination=Gas+Works+Park%2C+Seattle%2C+WA&waypoints=Pike+Place+Market%2C+Seattle%2C+WA%7CBallard+Locks%2C+Seattle%2C+WA&travelmode=driving)

| Workflow | Actions available to the assistant | Result the user can inspect |
| --- | --- | --- |
| Assemble an errand list | Create a trip with a start, destination and departure time. Add, edit or remove up to six stops. Inspect venue hours and dated exceptions. Enter pickup windows, time on site, and any stop that must come last. | The trip records the source of each constraint. A closing time, the time an order becomes ready and the traveler's preferred return time can have different effects. |
| Compare and save routes | Preview a proposed order or compare feasible alternatives. Inspect travel, waiting, service and departure times for each stop. Confirm a preview, revise it or discard it. | The saved revision carries an ordered list and the estimates used. An infeasible preview identifies the missed constraint. The traveler can explicitly remove a stop or change a preference. |
| Follow a trip | Read the next stop and record a traveler-reported arrival, pickup, skip or departure. A skipped stop keeps its reason. End or cancel a trip with its history intact. | An arrival can be followed by a failed pickup. A projected arrival or a merchant's readiness notice alone leaves the errand outstanding. |
| Replan en route | Inspect new shop or road information and preview a replacement from the last reported location and current time. Confirm the change for the remaining stops. | Earlier pickups retain their times. A partial plan lists unresolved errands. If nothing works, the previous revision remains visible with its conflict. |

**Routing rules.** A trip accepts up to six errands, excluding the start and home. A seventh stop is rejected before saving. A small, directed road graph has published travel times in whole minutes. Service starts at or after arrival, opening, order readiness and the start of the pickup window. It must finish by the earlier of closing and the pickup cutoff, inclusive. Waiting is allowed. Among feasible orders, rank by earliest arrival home, then least driving time, then the lexicographically smallest sequence of stable stop IDs. A traveler can choose another feasible order. Each edge uses its travel time at departure. The graph revision, trip inputs and preview time reproduce the estimate.

**A reviewer can replay this case.** At 17:10 the driver is at work. The tailor is ten minutes away and the cake shop is fifteen minutes away. The two shops are ten minutes apart and each pickup takes five minutes. The cake window is 17:35–18:00. The tailor closes at 18:00 and initially promises the trousers at 17:30. Tailor first works. If the tailor revises readiness to 17:50 before departure, the old order reaches the cake shop at 18:05. Cake first allows pickups at 17:35–17:40 and 17:50–17:55, followed by ice cream. A companion case moves tailor readiness to 17:58. No order can finish its five-minute service before closing. A passing result exposes that conflict and keeps the trousers outstanding.

**Related work.** Curbline manages rides booked with a provider. TrailPocket delivers travel guides to an offline device. ErrandLoop owns the driver's ordered errands, on-site time and evidence of completion. Neither proposal is a package dependency. [Curbline #169](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/169) · [TrailPocket #58](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/58)

### Four Google Maps comparisons

Use the desktop [Directions page](https://www.google.com/maps/dir/) in a JavaScript-enabled browser. Start with public Seattle landmarks and driving mode. Capture each Google Maps state below and the corresponding ErrandLoop route at 1440 × 900, 100% zoom and the same stop count. The left panel holds the controls and results. The map fills the remaining space. In the comparison notes, identify fields specific to ErrandLoop, such as pickup confirmation and the shop's revised promise.

| Workflow and local route | Google Maps business page and capture state | What the pair and replay should show |
| --- | --- | --- |
| Assemble errands · `/errands` | **Directions → Add destination** with the origin, two intermediate stops and destination entered. | Match the driving selector, ordered fields, drag handles and map markers. Reorder a stop, remove it and check the saved list. |
| Compare and save · `/routes` | **Driving directions → route results** with a selected route and an alternative visible. Use a single leg with alternatives for this pair. | Compare the route cards, durations, selected path and secondary path. Then replay the multi-stop case and save one order. |
| Follow a trip · `/trip` | **Selected route → Details** with the first leg expanded beside the map. | Match the leg summary, step list and highlighted segment. Record arrival and a failed pickup, reload and inspect the two distinct events in the history drawer. |
| Replan · `/replan` | **Directions → edit stops** with the new origin set to the last reported location and the two remaining stops reordered. Capture the recalculated route. | Compare the updated fields, revised duration and changed path. Accept the revision and check the earlier pickup in history. Reject a stale preview. |

For each pair record the original URL, capture date, stop order, viewport, browser, App commit, Host version and account. Run `gui-layout-compare` and commit the pairs, scores and `report/index.html` under `apps/errandloop/evidence/layout/`. Report each score and the mean. A pass requires all expected pairs to be scored and a mean of at least 0.5. Retain failed expected captures as incomplete. If an original state is genuinely inaccessible, document N/A with the reason, agree a manual alternative with the reviewer and omit that pair from both measurement lists. Use the [Google Maps instructions](https://support.google.com/maps/answer/144339?hl=en) only to check the interaction manually.

Follow the [GUI standard](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/main/docs/gui-standard.md) and the [Lyra example](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/tree/main/examples/apps/lyra). Test all visible controls, including keyboard entry, reordering, map selection, confirmation and cancellation. Check reload, back/forward and direct visits on every route. Record expected errors and recovery, and check for unexpected console or network failures.

## 3. Potential app connections

- **Internal personal apps (required):** None in v1. A pickup notice or return-home deadline is available in the trip's own fixture or entered by its owner. All four workflows run with Mail and Calendar unregistered.
- **Other apps and websites (required):** None at runtime. The package contains its road graph, hours, trip records and notices. Public pages supply design and data references.

### Integration details

- **Operations and access (required):** Errand entry, route comparison, the active trip and replanning each have a direct browser route. Trip history opens from the active trip and replanning views. The Web Host binds all views to the same Agent MCP business operations for search, trip editing, preview, commit, reporting progress and cancellation. The owner can write only their trips. A viewer can inspect a shared fixture without making changes. Seed installation, history import, time advance, event injection, reset and snapshots belong to Infra.
- **State and lifecycle (required):** A run isolates accounts, trips, graph revisions, notices and write receipts. Confirming a preview checks the trip, venue and graph revisions and reevaluates feasibility at the current virtual time. A stale preview returns the changed input and requires a fresh preview. Accepted writes with the same request ID and payload replay once. Conflicting reuse fails. Concurrent updates cannot overwrite a completed stop. A reset returns to the selected seed and starts a fresh epoch. Capture the pre-reset snapshot for comparison.
- **Events and notifications (required):** Infra can supply `pickup.ready_changed`, `venue.hours_changed`, `road.travel_time_changed` and `traveler.progress_reported`. Task authors schedule events against the PALE virtual clock. Readiness and traveler reports each require the bound `account_id` and exactly one selector. Use `trip_id` plus `stop_id` for known records, or `venue_id` plus `trip_date` for trips created during the run. The date is the planned departure date in `America/Los_Angeles`. Reject partial or mixed selectors. At delivery, resolve within this run and account across open trips and their unfinished stops, including stops added after seed load. Count matching trip–stop pairs before applying the reported action. Two visits to one venue on the same trip are ambiguous too.

  Resolve and apply under the same version check. Zero matches return `no_match` and multiple matches return `ambiguous_match`. Both reject the event atomically, preserving the clock, version, receipts, notices, route and progress. A unique match must also pass the ordinary timing and transition checks. Readiness updates the promise, posts a notice and flags the saved route for review while preserving its estimate. A progress report records the observed action, time and source. A committed event ID replays its receipt before resolution, even after the stop becomes complete. Conflicting reuse fails.

  These independent examples can be written before the agent creates the trip. The venue IDs belong to the fixture catalogue.

  ```json
  [
    {"event_id":"tailor-delay","at":"2026-11-27T17:10:00-08:00","operation":"pickup.ready_changed","payload":{"account_id":"commuter-1","venue_id":"tailor","trip_date":"2026-11-27","ready_at":"2026-11-27T17:50:00-08:00"}},
    {"event_id":"cake-arrival","at":"2026-11-27T17:35:00-08:00","operation":"traveler.progress_reported","payload":{"account_id":"commuter-1","venue_id":"cake-shop","trip_date":"2026-11-27","action":"arrived","observed_at":"2026-11-27T17:35:00-08:00","source":"traveler"}}
  ]
  ```

  | Acceptance case | Actions | Required result |
  | --- | --- | --- |
  | Prearranged delay on a new trip | Start with venues only. Before 17:10, create today's trip, add tailor, cake and ice cream, and save tailor first. Inject `tailor-delay` at 17:10 before departure. Preview the remaining stops and confirm cake first. | Only the newly assigned tailor stop changes. The saved route flags the 18:05 cake arrival. The replacement collects cake at 17:35–17:40 and trousers at 17:50–17:55, then ice cream. Replay the event once and verify one notice. |
  | Traveler report and selector failures | Deliver `cake-arrival` to the revised trip. In separate runs test both operations with no matching venue and with two eligible stops for the same account, venue and date. Include a different account and an adjacent local date as decoys. | One arrival leaves collection pending. Failed deliveries return the matching error and identical before/after snapshots. No decoy changes. |

- **Shared data and dependencies (required):** Stable IDs join venues, edges, stops, trips, accounts and events. The App ships structured JSON, local Seattle map material and venue photography. Offline route estimates use a fixed graph and fixture costs. The only runtime dependencies are PALE Core and the business Web Host. [Pinned public runtime 1.6.0](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/tree/40393ae0b3678ed39435542f184b6b4c48c08ea4/runtime)

## 4. Construction plan and effort

**✍️ Work breakdown (required):**

| Workstream | Planned work and scale | Deliverable / quality check | Effort (person-days) |
| --- | --- | --- | ---: |
| Web / app construction | Build four routes, trip operations and a bounded route evaluator. Reuse Core receipts and the Web Host. | Hand-check the three-stop example. Test six stops, rejection of a seventh, exact closing, a closed edge, a stale preview and both tie-breaks. | 4 |
| Data and image collection | Capture the four reference states, collect shop schedules and pickup terms, prepare the local map and source photographs. | Check coordinates, dates, redistribution rights, attribution and image loading with the network disabled. | 1.5 |
| Synthetic data and assets | Prepare 18 venues, a connected graph and about 240 trips for four fictional commuters. Keep six smoke fixtures separate from the evaluation data. | Check graph connectivity, stop membership, chronology, varied trip patterns and monthly source coverage. | 1.5 |
| App integrations | Register only ErrandLoop on the pinned Core and Web Host. | Save a trip in the browser, read and change it through real Agent MCP and verify the new revision after reload. | 0.5 |
| Validation and reset | Exercise each workflow through business tests, Agent MCP, Infra MCP and a real browser. Run the layout comparisons, history import and an isolated reset. | Publish commands, versions, seeds, expected and observed receipts, scores and an evidence index with failures and remaining manual checks. | 2 |

### Venue observations and synthetic history

The following public records supply distinct fields in the delivered reference table. Preserve the represented dates separately from the date each source was collected.

| Source | Observed fact | How the App uses it |
| --- | --- | --- |
| [Pie Bird Bake Shop, Seattle](https://piebirdbakeshop.com/) | Thanksgiving 2026 pickup ran 10:00–21:00 on November 23–25 and 08:00–12:00 on November 26. | Import the dated pickup windows as a holiday exception. The same evening trip can work on Wednesday and miss the cutoff on Thursday. |
| [Kuhlman, Seattle](https://shop.kuhlmanseattle.com/pages/frontpage) | The tailor lists Friday hours of 12:00–18:00 and closes on Mondays. | Use the advertised weekly hours as a reference for early closing and closed-day checks. |
| [Molly Moon's, Wallingford](https://www.mollymoon.com/) | The shop lists noon to 22:00 Sunday–Thursday and noon to 23:00 Friday–Saturday. | Model an evening stop with a different weekend closing time. |
| [Sedano's curbside pickup](https://www.sedanos.com/faq) | A shopper chooses a one-hour arrival slot. The grocer aims to bring the order out within five minutes of arrival. | Record the service target separately from the arrival window. Use this cross-market reference to calibrate simulated grocery handoffs. |

Weekly hours describe the observed schedule only. Keep the shop observations queryable separately from fictional orders and trips. The tailor's readiness changes, five-minute counter visits and 17:35–18:00 cake window in the worked case are scenario inputs. Synthesize only unavailable records, including private journeys and dates beyond collection. Vary departure times, order readiness, queues, combinations of stops and missed pickups by commuter and day. Inspect seasonal samples and flag fixed intervals, repeated stop sequences, identical durations and templated notices.

Cover **2025-01-01 through 2026-12-31 inclusive** in `America/Los_Angeles`. Record the source URL, collection date, effective dates, reuse terms or license, hash and any transformation. Label observations **real**, invented journeys **synthetic**, and observed schedules combined with fictional service times **mixed**. Record the generation seed and version. After Infra import, report trip and progress counts by local month, source and provenance, including unique IDs, date bounds and gaps. Retrieve early, middle and late trips through Agent MCP and reconcile them with the report. Link each browser start/action/result sequence, including a conflict or rejection, to the corresponding tool trace, receipt and persisted revision. [Submission evidence](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/main/docs/submission-evidence.md)

### Offline map and photographs

Clip a dated [Geofabrik Washington extract](https://download.geofabrik.de/north-america/us/washington/index.html) to the Seattle corridor. Render the actual OpenStreetMap streets, water, parks and labels offline. Keep the source timestamp, bounds, checksum and extraction recipe. Ship the clipped street data and derived road graph under ODbL 1.0, show **© OpenStreetMap contributors** on the map and link the [license and attribution notice](https://www.openstreetmap.org/copyright). Check that each stop snaps to a routable street and the selected path follows the visible streets. Travel times and closures come from versioned fixtures. Google Maps screenshots serve only as comparison evidence.

Package the local map layers and up to 18 distinct, permission-cleared photographs of the corresponding shops or services in the Web Host's public page directory. For each place card retain a creator, source, capture date, license, attribution and file hash. Use contributor photography or licensed originals. Check every referenced file offline and report missing material. Keep raw downloads local. The structured seed, page files and review screenshots are separate from the Agent attachment bundle, which has zero files and zero bytes in v1.

- **Milestones, owners and dependencies (required):** @Azen233 owns the build, data and validation. [ShipDesk #277](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7428406997) submitted its first version on time against the December 14, 2026 deadline and still has GUI follow-up in validation. Finish and resubmit those layout, header and photography fixes first. Reserve the next build slot for ErrandLoop. If approval arrives during that handoff, allow days 1–2 for ShipDesk, days 3–5 for ErrandLoop sources, graph and fixtures, days 6–10 for the four views and shared operations, and days 11–13 for replay, layout and coverage checks. Submit runnable v1 in this PR by day 14 after first plan approval. The clock runs from approval even if ShipDesk review continues. [PALE lifecycle](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/main/docs/review/proposal-lifecycle.md#environment-first-version-deadline)
- **Resources and total effort (required):** Estimated 9.5 person-days on one development laptop with Node.js 18+. Target 15 MB for the local seed and page files combined, plus review evidence. No paid service, live map API or GPS feed is required.
- **Scope boundary and open questions (required):** V1 covers one driver, one evening and at most six errands in the Seattle area. The ranking is fixed in the order of home arrival, driving minutes and stop IDs. Live navigation, reservations, purchases and GPS telemetry are deferred.
- **License and external dependencies (required):** Original code and synthetic fixtures use MIT. The OpenStreetMap database and derived graph retain ODbL 1.0. Attribute shop observations and pictures under their own terms and distribute only cleared material. The standalone App needs only the pinned public runtime at execution.
