# ShipDesk implementation review evidence

Tested implementation: [`ca76da27ef9bfac4e16d6113a78769b0bdecddc1`](https://github.com/Azen233/Personal-Agents-Last-Exam/commit/ca76da27ef9bfac4e16d6113a78769b0bdecddc1), with upstream `40393ae` merged. The [PR commit list](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277/commits) includes the subsequent evidence commit. The approved proposal blob remains `22677a113b4d926e5fc6ed4f52d6e14c9bfb736e`.

[Run the App or open a populated sender account](../README.md) · [Review request](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7337600182) · [Layout report](layout/report/index.html) · [Four official-guide comparisons](layout/manual.html)

## December 7 review update

The [latest review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7428406997) prompted a utility row, a gray navigation band with working Quick Tools and a revised page frame. The browser also tested the address-book shortcut, shipment lookup, packaging changes and image decoding. Two [licensed photographs](../gui/images/CREDITS.md) replace the illustrated packaging and service assets. Tube sizing uses instructions. The on-screen label identifies tracking with text.

The [USPS holiday calendar](https://about.usps.com/newsroom/events/) supplies three published dates spanning November and December 2026, retrieved December 7 Pacific. The [calendar facts](../fixtures/postal-holidays.json) affect simulated handover dates. The November 25 mailing moves to November 27. Private transactions are synthetic throughout. [Monthly source coverage](history.json) reports 267 distinct UTC dates from January 1, 2025 through December 31, 2026. Each record counts once by its creation or transaction time. The distinct-date union also includes visits, scans and decisions. Per-account hashes cover the imported records. The published dates are calendar inputs and contribute zero private transaction records.

## GUI validation

Chrome opened the shared Web Host at 1280 × 900. The browser followed visible controls and checked the authoritative state through a separate test client. The [browser report](browser.json) records the browser version, downloaded PDF hash and page errors. Reproduce with `node apps/shipdesk/tests/browser.cjs .artifacts/shipdesk-browser` after installing the Playwright dependency.

| Workflow | Recorded state and checks |
| --- | --- |
| Prepare | [Saved shipment](layout/workflows/01-draft.png). The form resolves the selected sender and recipient, requires normalized-address confirmation for a quote and offers packaging and weight fields. The browser also saved and removed an address-book entry. |
| Buy | [Service choices](layout/workflows/02-quote.png) and [confirmation](layout/workflows/02-confirmation.png). The browser observed an empty ledger before confirmation and a single charge after purchase. Advancing virtual time removed the expired quote from checkout. |
| History | [Purchased label](layout/workflows/03-history.png) and [populated history](layout/workflows/03-populated-history.png). Search accepted Enter, the PDF viewer opened in one click and the download hash matched MCP. The browser checked pagination in both directions and Ship Again opened a draft. |
| Pickup | [Booked visit](layout/workflows/04-pickup.png). The browser previewed, returned to edit instructions, previewed again and booked. Reload and browser history use actual routes. |
| Refunds | [Refund preview](layout/workflows/05-request.png) and [denied request](layout/workflows/05-refund.png). Repeated preview yielded one submit control. An acceptance scan during review preserved the pending request, blocked approval and allowed a denial with zero credit. Ineligible labels had no request control. |

The [layout index](layout/README.md) identifies the single live pair and the four account or purchase states supported by documentation for manual inspection. The pickup score was 0.58. Human assessment of visual similarity and dataset realism remains open.

## Reproduction and reports

Run from the repository root at the tested implementation using a clean LF checkout. The [App README](../README.md) lists the App commands. `node runtime/tests/run.cjs` is the repository's `npm test` entry point.

| Evidence | Check |
| --- | --- |
| [App verifier](verifier.json) | Linux Node 22.16.0, 40 checks. The reported package digest belongs to the tested implementation commit above. |
| [Public runtime](runtime.json) · [domain and extensibility TAP](domain.tap) | All 22 public stages and all 16 listed tests passed. The runtime test checks absent expiry, before, exactly at and after expiry, and an invalid deadline. |
| [MCP replay](mcp.json) · [transactions](transactions.json) | Event targeting across duplicate purchases, refund race, permission checks, concurrent purchase and reset. Both replay runs ended with a net charge of 595 cents. |
| [PDF capacity](capacity.json) | Loaded 32 seeded PDFs and bought 32 more. The next purchase failed without a new label or charge. |
| [History](history.json) | Six sender accounts, 135 purchases and 528 business records across 24 months. The report gives actual monthly counts and per-account hashes after Infra import. |
| [Two sender call traces](sender-smoke.json) | Fresh scripted reproductions of the two earlier Agent tasks. Calls and observed results cover retrieving Morgan's existing PDF and reporting the pending refund after a carrier scan. Run `node apps/shipdesk/tests/sender-smoke.cjs`. |
| [Earlier submissions](previous/README.md) | Archived reports and screenshots are labeled with their original revisions. |

## Infra decision requested

Please review `runtime/core/resource-access.cjs` and `runtime/registrations/shipdesk.json` together. The optional `available_until` on a parent relationship uses the virtual clock, includes the instant of expiry, and fails closed for an invalid timestamp. Without that parent check an already issued resource URI could outlive the label's print window. The [contract](../../../docs/environment-architecture.md) and [runtime access test](../../../runtime/tests/extensibility.test.cjs) accompany the change. The registration maps a label to the existing read-only `shipdesk.labels.get` permission. Infra agreement and independent maintainer acceptance are pending.
