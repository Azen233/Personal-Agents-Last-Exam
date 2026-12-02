# Environment Track proposal

**Proposed PR title:** `[Environment Proposal] [Travel & commuting] ErrandLoop after-work errands and multi-stop route changes`

## 1. App and domains

- **Authors / GitHub handles (required):** [@Azen233](https://github.com/Azen233), proposal author and proposed App maintainer. Prepared with AI assistance.
- **Reference app or website / URL (required):** Google Maps lets a driver add and reorder destinations. ErrandLoop uses that familiar interaction to plan a fictional evening of pickups with opening hours, service times and changing readiness. [Google Maps directions and multiple destinations](https://support.google.com/maps/answer/144339?hl=en)
- **Primary domain (required):** Travel & commuting
- **Secondary domains (optional):** None

## 2. What you plan to build

**✍️ Your answer (required):** ErrandLoop is a small route planner for a person driving home with several things to do. A shopper can give the assistant a tailor's closing time, a cake pickup window and a request to buy ice cream last. The assistant can compare stop orders, save one, then revise the unfinished part of the trip when a shop sends a delay. The traveler can open the trip later and see what still needs doing and why the route changed.

| Workflow | Actions available to the assistant | Result the user can inspect |
| --- | --- | --- |
| Assemble an errand list | Create a trip with a start, destination and departure time. Add, edit or remove up to six stops. Inspect venue hours and dated exceptions. Enter pickup windows, time on site, and any stop that must come last. | The trip records the source of each constraint. A closing time, the time an order becomes ready and the traveler's preferred return time can have different effects. |
| Compare and save routes | Preview a proposed order or compare feasible alternatives. Inspect travel, waiting, service and departure times for each stop. Confirm a preview, revise it or discard it. | The saved revision carries an ordered list and the estimates used. An infeasible preview identifies the missed constraint. The traveler can explicitly remove a stop or change a preference. |
| Follow a trip | Read the next stop and record a traveler-reported arrival, pickup, skip or departure. A skipped stop keeps its reason. End or cancel a trip with its history intact. | An arrival can be followed by a failed pickup. A projected arrival or a merchant's readiness notice alone leaves the errand outstanding. |
| Replan en route | Inspect new shop or road information and preview a replacement from the last reported location and current time. Confirm the change for the remaining stops. | Earlier pickups retain their times. A partial plan lists unresolved errands. If nothing works, the previous revision remains visible with its conflict. |

**Routing rules.** A small, directed road graph has published travel times in whole minutes. Each stop consumes its listed service time. Service can start once the venue is open and the order is ready. It must finish by the applicable closing or pickup cutoff, inclusive. Waiting at a stop is allowed. The route comparison respects hard constraints first, then ranks feasible orders by projected arrival home, driving minutes and stable stop IDs. It can surface a different feasible order chosen by the user. Time-dependent road costs are evaluated at departure on each edge. A route estimate is reproducible from the graph revision, trip inputs and preview time.

**A reviewer can replay this case.** At 17:10 the driver is at work. The tailor is ten minutes away and the cake shop is fifteen minutes away. The two shops are ten minutes apart and each pickup takes five minutes. The cake window is 17:35–18:00. The tailor closes at 18:00 and initially promises the trousers at 17:30. Tailor first works. If the tailor revises readiness to 17:50 before departure, the old order reaches the cake shop at 18:05. Cake first allows pickups at 17:35–17:40 and 17:50–17:55, followed by ice cream. A companion case moves tailor readiness to 17:58. No order can finish its five-minute service before closing. A passing result exposes that conflict and keeps the trousers outstanding.

**Related work.** Curbline manages rides booked with a provider. TrailPocket delivers travel guides to an offline device. ErrandLoop owns the driver's ordered errands, on-site time and evidence of completion. Neither proposal is a package dependency. [Curbline #169](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/169) · [TrailPocket #58](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/58)

## 3. Potential app connections

- **Internal personal apps (required):** None in v1. A pickup notice or return-home deadline is available in the trip's own fixture or entered by its owner. All four workflows run with Mail and Calendar unregistered.
- **Other apps and websites (required):** None at runtime. The package contains its road graph, hours, trip records and notices. Public pages supply design and data references.

### Integration details

- **Operations and access (required):** Four browser views cover errands, route comparison, active trip and history. The Web Host binds them to the same Agent MCP business operations for search, trip editing, preview, commit, reporting progress and cancellation. The owner can write only their trips. A viewer can inspect a shared fixture without making changes. Seed installation, history import, time advance, event injection, reset and snapshots belong to Infra.
- **State and lifecycle (required):** A run isolates accounts, trips, graph revisions, notices and write receipts. Confirming a preview checks the trip, venue and graph revisions and reevaluates feasibility at the current virtual time. A stale preview returns the changed input and requires a fresh preview. Accepted writes with the same request ID and payload replay once. Conflicting reuse fails. Concurrent updates cannot overwrite a completed stop. A reset returns to the selected seed and starts a fresh epoch. Capture the pre-reset snapshot for comparison.
- **Events and notifications (required):** Infra can supply `pickup.ready_changed`, `venue.hours_changed`, `road.travel_time_changed` and `traveler.progress_reported`. For example, a readiness change names the account, trip, stop, effective time and new ready time. It adds an in-app notice, marks an affected saved route for review and preserves the original estimate. Repeated event IDs have one effect. A user report carries an observation time and source. Task authors choose event timing. All estimates use the PALE virtual clock.
- **Shared data and dependencies (required):** Stable IDs identify venues, edges, stops, errands, trips, accounts and events. The package ships UTF-8 JSON and a locally drawn schematic map. It requires the public PALE Core and business Web Host. It uses no external routing API, tiles or location feed. The reviewed baseline is runtime 1.6.0 at the linked revision. [Pinned runtime](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/tree/b4c340d3981a0d0cf21ed8fef99ab320f659c07c/runtime)

## 4. Construction plan and effort

**✍️ Work breakdown (required):**

| Workstream | Planned work and scale | Deliverable / quality check | Effort (person-days) |
| --- | --- | --- | ---: |
| Web / app construction | Build the four views, trip operations and a bounded route evaluator. Reuse Core receipts and the Web Host. | Compare every route in the three-stop fixture against hand-calculated times. Test exact closing time, a closed road, a stale preview and two equal routes. | 4 |
| Data and image collection | Record public reference screens for stop entry and reordering. Use dated observations of public branch hours as a November 2026 reference for venue schedules. | Manifest each URL, collection date, represented dates and source hash. Keep factual hour observations separate from fictional store schedules. [Seattle Public Library locations and hours](https://www.spl.org/hours-and-locations) | 0.5 |
| Synthetic data and assets | Generate 18 venues, a connected graph and 240 historical trips across four fictional commuters. Vary day of week, seasonal hours, readiness changes, skipped stops and reported outcomes. | Check graph connectivity, closed-edge handling, stop membership and time ordering. Supply six small smoke fixtures separately. | 1.5 |
| App integrations | Package against the pinned Core and Web Host with a standalone registry entry. | Launch with only ErrandLoop registered. Open a saved trip in the browser, change it through real MCP and verify the revision after reload. | 0.5 |
| Validation and reset | Exercise every workflow through business tests, Agent MCP, Infra MCP and a real browser. Run the dated history import and an isolated reset. | Publish commands, versions, expected and actual receipts, repeatable seeds and an evidence index with failures and remaining manual checks. | 2 |

**History and evidence.** Deliver evaluation data for 2025-01-01 through 2026-12-31 inclusive in `America/Los_Angeles`. Count unique trip and progress IDs by their local occurrence date. Load the history through Infra, query trips from the first, middle and last months through the Agent interface, and reconcile IDs with the monthly manifest. Each month reports record counts, observed sources, generated records, bounds and gaps. Preserve dated November source observations used to model hours. Generate unavailable periods, including dates after collection, with an identified seed and generator version. Keep public observations and fictional movements separately queryable. For each workflow, index dated reference captures, matching implemented screenshots and a start/action/outcome sequence, including an invalid or conflicting path. Use a reference capture for the closest available product interaction and label App-specific additions. Record App commit, browser, Host, viewport, account, MCP trace and state revision. [PALE submission evidence](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/b4c340d3981a0d0cf21ed8fef99ab320f659c07c/docs/submission-evidence.md)

- **Milestones, owners and dependencies (required):** @Azen233 owns design revisions, implementation, data and evidence. Target days 1–3 for route arithmetic and fixtures, days 4–7 for MCP and browser flows, and days 8–12 for history, replay and evidence. Submit runnable v1 in this PR within 14 calendar days of first plan approval. Independent reproduction uses the published commands.
- **Resources and total effort (required):** Estimated 8.5 person-days on one development laptop, Node.js 18+, under 15 MB of runtime fixtures, plus browser evidence. No paid data, GPU or hosted service.
- **Scope boundary and open questions (required):** V1 covers one driver, one evening, one fictional region and up to six errands. Live navigation, merchant reservations, purchases and GPS telemetry are deferred. The stop limit and exact ranking are explicit review decisions that can be changed before scope approval.
- **License and external dependencies (required):** Original code, graphics and generated fixtures will use the repository's MIT license. Attribute public factual observations and retain their terms in the source manifest. Link third-party reference screens as review evidence subject to source permissions. Runtime dependencies are limited to the pinned PALE package.
