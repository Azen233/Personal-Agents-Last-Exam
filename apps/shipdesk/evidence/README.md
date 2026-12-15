# ShipDesk implementation review evidence

Tested implementation: [`886f39ece7060740076344d0f1c9df0dc7252349`](https://github.com/Azen233/Personal-Agents-Last-Exam/commit/886f39ece7060740076344d0f1c9df0dc7252349), with upstream `40393ae` merged. The [PR commit list](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277/commits) includes the subsequent evidence commit. The approved proposal blob remains `22677a113b4d926e5fc6ed4f52d6e14c9bfb736e`.

[Run the App or open a populated sender account](../README.md) · [Review request](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7647204860) · [Layout report](layout/report/index.html) · [Four official-guide comparisons](layout/manual.html)

## December 14 GUI follow-up

[Refund activity](layout/workflows/05-refund.png) now has separate tracking, reason, dated event and credit fields. Chrome checked column separation, accepted and denied states and decoded each package image, including the [historic mailing tube](layout/workflows/01-tube.png) from the [Smithsonian](../gui/images/CREDITS.md). The [two-page comparison](layout/report/index.html) scores 0.76 for postage and 0.58 for pickup, mean 0.67. The calculator comparison measures structure. Estimated zones can produce different retail prices. The reviewer accepted the public dataset in the [latest review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7647204860).

## December 9 data review

[Source links and pricing rules](../POSTAL.md) · [Dataset manifest](../contribution/dataset.json) · [Monthly reconciliation](postal.json) · [Imported histories](history.json)

The six history bundles share 1,788 published rows. Counting the catalog once gives 1,788 / 2,316 public records (77.20%). These comprise 1,720 dated retail weight rows across eight editions, 42 GeoNames city/ZIP points, 23 calendar dates and three service ranges. The 528 private records remain synthetic (0 real). Of those, 135 purchases and 157 ledger entries reflect modeled postage and credits. The remaining 236 are drafts, pickups and refunds. Private customer histories were unavailable. No post-collection transaction is presented as observed.

Run `node apps/shipdesk/tests/postal.cjs` to reproduce the split and check every label against its price row and ledger. The 135 labels used 76 distinct rows. In November 2026 all six purchases use the October 4 table. For example, the November 28 smoke parcel from Eugene to Hubbard weighs 500 g. Estimated zone 2 and the 2 lb Ground Advantage row give 1,200 cents, matching both [MCP runs](mcp.json). ZIP-based zones are estimates. Current service ranges and coordinates are proxies for unavailable historical vintages.

The UTC union covers 271 synthetic activity dates and 291 dates including effective dates and calendar facts within January 1, 2025 through December 31, 2026. All 24 months have purchases. March, April and August 2025 and March and August 2026 have no newly dated public records. Carry-forward tables remain available. The manifest separates these counts from new observations.

The history generator produces six distinct address books, 131 dimension combinations, 132 weights and 179 scans across 93 elapsed-hour offsets. There are 44 pickup instructions (at most three uses each) and 26 pickup outcome reasons. The browser visited all five workflows again. The [reviewer](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7549785787) accepted the four signed-in N/A cases. The earlier pickup comparison is retained unchanged.

## GUI validation

Chrome opened the shared Web Host at 1280 × 900. The browser followed visible controls and checked the authoritative state through a separate test client. The [browser report](browser.json) records the browser version, downloaded PDF hash and page errors. Reproduce with `node apps/shipdesk/tests/browser.cjs .artifacts/shipdesk-browser` after installing the Playwright dependency.

| Workflow | Recorded state and checks |
| --- | --- |
| Prepare | [Saved shipment](layout/workflows/01-draft.png). The form resolves the selected sender and recipient, requires normalized-address confirmation for a quote and offers packaging and weight fields. The browser also saved and removed an address-book entry. |
| Buy | [Service choices](layout/workflows/02-quote.png) and [confirmation](layout/workflows/02-confirmation.png). The browser observed an empty ledger before confirmation and a single charge after purchase. Advancing virtual time removed the expired quote from checkout. |
| History | [Purchased label](layout/workflows/03-history.png) and [populated history](layout/workflows/03-populated-history.png). Search accepted Enter, the PDF viewer opened in one click and the download hash matched MCP. The browser checked pagination in both directions and Ship Again opened a draft. |
| Pickup | [Booked visit](layout/workflows/04-pickup.png). The browser previewed, returned to edit instructions, previewed again and booked. Reload and browser history use actual routes. |
| Refunds | [Refund preview](layout/workflows/05-request.png) and [denied request](layout/workflows/05-refund.png). Repeated preview yielded one submit control. An acceptance scan during review preserved the pending request, blocked approval and allowed a denial with zero credit. Ineligible labels had no request control. |

The [layout index](layout/README.md) identifies both public pairs and the four account or purchase states supported by documentation for manual inspection. The pickup score was 0.58. Dataset acceptance remains with the reviewer.

## Reproduction and reports

Run from the repository root at the tested implementation using a clean LF checkout. The [App README](../README.md) lists the App commands. `node runtime/tests/run.cjs` is the repository's `npm test` entry point.

| Evidence | Check |
| --- | --- |
| [App verifier](verifier.json) | Linux Node 22.16.0, 40 checks. The reported package digest belongs to the tested implementation commit above. |
| [Public runtime](runtime.json) · [domain and extensibility TAP](domain.tap) | All 22 public stages and all 16 listed tests passed. The runtime test checks absent expiry, before, exactly at and after expiry, and an invalid deadline. |
| [MCP replay](mcp.json) · [transactions](transactions.json) | Event targeting across duplicate purchases, refund race, permission checks, concurrent purchase and reset. Both replay runs ended with a net charge of 1,200 cents. |
| [PDF capacity](capacity.json) | Loaded 32 seeded PDFs and bought 32 more. The next purchase failed without a new label or charge. |
| [History](history.json) | Six sender accounts, 135 purchases and 528 business records across 24 months. The report gives actual monthly counts and per-account hashes after Infra import. |
| [Two sender call traces](sender-smoke.json) | Fresh scripted reproductions of the two earlier Agent tasks. Calls and observed results cover retrieving Morgan's existing PDF and reporting the pending refund after a carrier scan. Run `node apps/shipdesk/tests/sender-smoke.cjs`. |
| [Earlier submissions](previous/README.md) | Archived reports and screenshots are labeled with their original revisions. |

## Infra decision requested

Please review `runtime/core/resource-access.cjs` and `runtime/registrations/shipdesk.json` together. The optional `available_until` on a parent relationship uses the virtual clock, includes the instant of expiry, and fails closed for an invalid timestamp. Without that parent check an already issued resource URI could outlive the label's print window. The [contract](../../../docs/environment-architecture.md) and [runtime access test](../../../runtime/tests/extensibility.test.cjs) accompany the change. The registration maps a label to the existing read-only `shipdesk.labels.get` permission. Infra agreement and independent maintainer acceptance are pending.
