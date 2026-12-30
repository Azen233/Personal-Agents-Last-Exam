# ShipDesk implementation review evidence

Tested implementation: [`2852e9e54a4db592a20cfabf7ce3332298f0327b`](https://github.com/Azen233/Personal-Agents-Last-Exam/commit/2852e9e54a4db592a20cfabf7ce3332298f0327b), with upstream `40393ae` merged. The [PR commit list](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277/commits) includes the subsequent evidence commits. The approved proposal blob remains `22677a113b4d926e5fc6ed4f52d6e14c9bfb736e`.

[Run the App or open a populated sender account](../README.md) · [Review request](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-8148220290) · [Layout report](layout/report/index.html) · [Four official-guide comparisons](layout/manual.html)

## December 29 revision

[Chenngzz's review of e78a370](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-8148220290) confirmed the December 27 fixes and raised nine cases. Run `node apps/shipdesk/tests/browser.cjs .artifacts/shipdesk-browser` with Playwright and Chromium. Set SHIPDESK_BROWSER to a local Chrome executable if needed. The [driver](../tests/browser.cjs) calls the [redraw cases](../tests/redraw.cjs). The [report](browser.json) includes both the new and previous workflows.

| Case | Reproduction and check |
| --- | --- |
| 1. Unsaved forms | Select Riley Glen and 777 g. Refresh, delete another draft, save an address, then create a conflicting draft through MCP. Refresh from the error and [save the retained fields](layout/workflows/16-preserved.png). Verify the saved values by reading the snapshot. Tick two pickup packages and set instructions. Refresh, preview, advance time, confirm and refresh after the conflict. Both checked IDs and the instructions survive for another preview. |
| 2. Repeated taps | At 390 px, tap twice at the same coordinates with each of 120, 300, 500, 700 and 900 ms delays. Accept the delete dialog. Each pair changes the draft count by exactly one. A short lock covers replacement controls after redraw. |
| 3. Notices | Check the success text and its viewport bounds after saving and deleting drafts, saving and removing addresses, booking and cancelling pickups. |
| 4. Purchased drafts | Purchase through MCP, revisit the old edit link, check for the shipment link and absence of Update draft. A direct draft_save returns quote_already_used. [Business tests](../tests/business.test.cjs) compare the draft before and after. |
| 5. Pagination | Delete the ninth draft from offset 8. The URL returns to offset 0 and eight rows are available. |
| 6. Mobile history | [History](layout/workflows/15-mobile-history.png) has no horizontal overflow. Click Details to mark the row and reveal [Shipment details](layout/workflows/15-mobile-detail.png) in the viewport. |
| 7. Repricing | Review Ground, apply tariff_update, then confirm. [Compare rates and Edit draft](layout/workflows/17-tariff.png) target the original draft. The ledger stays unchanged. |
| 8. Calendar and coverage | Express on Dec 31 and Jan 17 first estimates Jan 2 and Jan 19 respectively. [Jan 18 as a ship date](layout/workflows/18-date.png) identifies the end of the price table. Two [federal calendar proxies](../POSTAL.md) extend estimates beyond the historical census. |
| 9. Read-only address book | Load read-only and open `/?book=open`. Check for absence of the write fields and the stray null string. |

All tests use local fixtures. PDF and preview retain NOT VALID FOR POSTAGE, a non-routable SD- identifier and no usable barcode. [Shared resource expiry and registration](#infra-decision-requested) still need Infra review.

## December 27 follow-up

The [review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-8031344932) lists six cases. The [browser script](../tests/browser.cjs) records [these checks](browser.json) on the shared host. The earlier USPS layout scores are historical.

1. Quote at 17:50 UTC, handover at 18:00, quote expiry at 18:05. The [business suite](../tests/business.test.cjs) checks the millisecond before handover and the boundary. Confirm at 18:01 and reload to see [Edit draft](layout/workflows/14-handover.png) without a new purchase option.
2. Two tabs compare separate quotes for the same draft. Buy in B and let A expire. A [links to the purchase](layout/workflows/12-paid.png) even after expiry. The ledger stays unchanged. [Transactions](transactions.json) exercise a competing purchase and a distinct quote submitted with the current version. Ship again creates a new draft.
3. Approve a refund during the print window. [History](layout/workflows/13-void.png) removes both print controls. The [MCP test](../tests/mcp.cjs) checks that the PDF tool and original asset URI both refuse access.
4. Search for Nov 28, 2026 or Awaiting handover, then repeat with ISO and underscore values. A miss offers a link back to all shipments.
5. The [history audit](history.json) checks all six senders. Twelve unsupported duplicate-postage reasons now describe unused postage credited before acceptance. Each approved label has no scans.
6. Each [service row](layout/workflows/02-quote.png) uses the parcel's [licensed packaging photo](../gui/images/CREDITS.md). Chrome decoded all three. The preview and PDF safety checks remain in the browser test.

## December 22 follow-up

[Chenngzz closed all nine prior items](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7829538950), including the label safety marking. The new [browser run](browser.json) covers two Chrome tabs connected to the same sender, the shared Web Host and an independent MCP client. Run [the browser test](../tests/browser.cjs) with the command below to regenerate these screenshots.

| Review item | Reproduction and observed result |
| --- | --- |
| Favicon | Open the app and fetch the [linked local parcel icon](../gui/favicon.ico). Chrome received HTTP 200 with the ICO content type and decoded it at 64 px. The icon is original ShipDesk artwork. |
| PDF ship date | Open [Shipment details](layout/workflows/03-history.png) and download the PDF. The downloaded file reads **Nov 28, 2026**. The [business test](../tests/business.test.cjs) also checks **Jan 5, 2027** for Priority. Both the preview and the downloaded file keep the warning and the SD- test number. The PDF omits the barcode and internal ID. |
| Refund requested | Keep a purchased shipment open in tab two, request a refund in tab one, then refresh tab two. The [list and detail](layout/workflows/09-refund-history.png) show the pending request alongside the carrier status. A scan changes the status to Accepted. The request stays visible until denial. [MCP checks](mcp.json) exercise history and direct label reads. The business tests cover cancellation and approval. |
| Expired quote | Open Review Priority. Advance the host clock 20 minutes, then click Confirm purchase. The [expired quote](layout/workflows/10-expired.png) survives [mobile reload](layout/workflows/10-expired-mobile.png). Compare rates opens a [fresh comparison](layout/workflows/11-requoted.png) for draft-8. The test checks that quote-9 becomes a new quote-10 for the same draft, with no change to the labels, drafts or ledger. It also checks that confirming an already purchased quote in tab two opens a link to the existing shipment without a second charge. |

The business test checks the millisecond before expiry, the exact 15-minute boundary, draft deletion and handover cutoff. Once handover closes, the page links to the original draft to change the ship date. No expired price can be purchased.

## December 17 interaction review

The [browser test](../tests/browser.cjs) uses a fresh run on the shared Web Host, a separate MCP client and sender 2's populated history. [Chrome results](browser.json) cover the desktop layout at 1280 × 900 and targeted phone checks at 390 × 844. Run the browser command below to regenerate the screenshots.

| [Review item](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7726972647) | What to reproduce |
| --- | --- |
| 1 · Accepted | [Preview](layout/workflows/03-history.png) and [PDF generation](../shipping.cjs) retain **NOT VALID FOR POSTAGE** and the non-routable SD- identifier. The preview and new downloads omit the extra simulation wording and internal label ID. The PDF has no barcode. The browser checks the download against the purchase hash. [Chenngzz accepted this wording](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7829538950). |
| 2 · Input and recovery | A blank saved name and an empty pickup selection produce guidance with no API call. Delete a displayed draft via MCP and compare rates in the browser. The [conflict message](layout/workflows/06-stale.png) offers Refresh, which removes the obsolete draft. |
| 3–4 · Services and packages | [Compare rates](layout/workflows/02-quote.png) uses the service heading in each review link. Preview one and then two eligible packages to see “1 package” and “2 packages”. |
| 5–6 · Address book and draft | [Sender 2](layout/workflows/08-addresses.png) shows the recipient and the actual Apt 8. User names are stored separately from IDs. Save an unconfirmed draft, compare rates, confirm both addresses and update. The old warning stays cleared on reload. |
| 7 · Navigation | Open `/nonsense` or `/history/deep/x` for Page not found. [Unknown shipment](layout/workflows/07-unknown.png) has no unrelated label or action. A valid label from page two opens by direct URL without an offset. |
| 8 · Refunds | [Pending credit](layout/workflows/05-pending.png) says “Credit pending”. Only a [denied request](layout/workflows/05-refund.png) in this test shows zero credit. |
| 9 · Keyboard | Open Quick Tools, focus a link and press Escape. The menu closes and keyboard focus returns to its summary. |

## December 14 GUI follow-up

[Refund activity](layout/workflows/05-refund.png) now has separate tracking, reason, dated event and credit fields. Chrome checked column separation, accepted and denied states and decoded each package image, including the [historic mailing tube](layout/workflows/01-tube.png) from the [Smithsonian](../gui/images/CREDITS.md). The [two-page comparison](layout/report/index.html) scores 0.76 for postage and 0.58 for pickup, mean 0.67. The calculator comparison measures structure. Estimated zones can produce different retail prices. The reviewer accepted the public dataset in the [December 14 review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7647204860).

## December 9 data review

[Source links and pricing rules](../POSTAL.md) · [Dataset manifest](../contribution/dataset.json) · [Monthly reconciliation](postal.json) · [Imported histories](history.json)

The six history bundles share 1,790 published rows. Counting the catalog once gives 1,790 / 2,318 public records (77.22%). These comprise 1,720 dated retail weight rows across eight editions, 42 GeoNames city/ZIP points, 25 calendar dates and three service ranges. The 528 private records remain synthetic (0 real). Of those, 135 purchases and 157 ledger entries reflect modeled postage and credits. The remaining 236 are drafts, pickups and refunds. Private customer histories were unavailable. No post-collection transaction is presented as observed.

Run `node apps/shipdesk/tests/postal.cjs` to reproduce the split and check every label against its price row and ledger. The 135 labels used 76 distinct rows. In November 2026 all six purchases use the October 4 table. For example, the November 28 smoke parcel from Eugene to Hubbard weighs 500 g. Estimated zone 2 and the 2 lb Ground Advantage row give 1,200 cents, matching both [MCP runs](mcp.json). ZIP-based zones are estimates. Current service ranges and coordinates are proxies for unavailable historical vintages.

The UTC union covers 271 synthetic activity dates and 291 dates including effective dates and calendar facts within January 1, 2025 through December 31, 2026. All 24 months have purchases. March, April and August 2025 and March and August 2026 have no newly dated public records. Carry-forward tables remain available. The manifest separates these counts from new observations.

The history generator produces six distinct address books, 131 dimension combinations, 132 weights and 179 scans across 93 elapsed-hour offsets. There are 44 pickup instructions (at most three uses each) and 26 pickup outcome reasons. The browser visited all five workflows again. The [reviewer](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7549785787) accepted the four signed-in N/A cases. The earlier pickup comparison is retained unchanged.

## GUI validation

Chrome opened the shared Web Host at 1280 × 900. The browser followed visible controls and checked the authoritative state through a separate test client. The [browser report](browser.json) records the browser version, downloaded PDF hash and page errors. Reproduce with `node apps/shipdesk/tests/browser.cjs .artifacts/shipdesk-browser` after installing the Playwright dependency.

| Workflow | Recorded state and checks |
| --- | --- |
| Prepare | [Saved shipment](layout/workflows/01-draft.png). The form resolves the selected sender and recipient, requires normalized-address confirmation for a quote and offers packaging and weight fields. The browser also saved and removed an address-book entry. |
| Buy | [Service choices](layout/workflows/02-quote.png) and [confirmation](layout/workflows/02-confirmation.png). The browser observed an empty ledger before confirmation and a single charge after purchase. Advancing virtual time replaced checkout with a same-draft comparison option. |
| History | [Purchased label](layout/workflows/03-history.png) and [populated history](layout/workflows/03-populated-history.png). Search accepted Enter, the PDF viewer opened in one click and the download hash matched MCP. The browser checked pagination in both directions and Ship Again opened a draft. |
| Pickup | [Booked visit](layout/workflows/04-pickup.png). The browser previewed, returned to edit instructions, previewed again and booked. Reload and browser history use actual routes. |
| Refunds | [Refund preview](layout/workflows/05-request.png) and [denied request](layout/workflows/05-refund.png). Repeated preview yielded one submit control. An acceptance scan during review preserved the pending request, blocked approval and allowed a denial with zero credit. Ineligible labels had no request control. |

The [layout index](layout/README.md) identifies both public pairs and the four account or purchase states supported by documentation for manual inspection. The pickup score was 0.58. The scores are from the earlier layout comparison. This revision reruns the interaction tests.

## Reproduction and reports

Run from the repository root at the tested implementation using a clean LF checkout. The [App README](../README.md) lists the App commands. Reproduce the TAP report with `node --test apps/shipdesk/tests/business.test.cjs apps/shipdesk/label-target.test.cjs runtime/tests/extensibility.test.cjs`. The 20 results include two address tests also imported by the business suite. `node runtime/tests/run.cjs` is the repository's `npm test` entry point.

| Evidence | Check |
| --- | --- |
| [App verifier](verifier.json) | Linux Node 22.16.0, 40 checks. The reported package digest belongs to the tested implementation commit above. |
| [Public runtime](runtime.json) · [domain and extensibility TAP](domain.tap) | All 22 public stages and all 20 listed tests passed. The runtime test checks absent expiry, before, exactly at and after expiry, and an invalid deadline. |
| [MCP replay](mcp.json) · [transactions](transactions.json) | Event targeting across duplicate purchases, refund race, permission checks, concurrent purchase and reset. Both replay runs ended with a net charge of 1,200 cents. |
| [PDF capacity](capacity.json) | Loaded 32 seeded PDFs and bought 32 more. The next purchase failed without a new label or charge. |
| [History](history.json) | Six sender accounts, 135 purchases and 528 business records across 24 months. The report gives actual monthly counts and per-account hashes after Infra import. |
| [Two sender call traces](sender-smoke.json) | Fresh scripted reproductions of the two earlier Agent tasks. Calls and observed results cover retrieving Morgan's existing PDF and reporting the pending refund after a carrier scan. Run `node apps/shipdesk/tests/sender-smoke.cjs`. |
| [Earlier submissions](previous/README.md) | Archived reports and screenshots are labeled with their original revisions. |

## Infra decision requested

The shared Web Host still returns a raw URI error on `/%E0%A4%A` before the App loads, as reported by the reviewer. That issue belongs to Infra. This revision does not change the Web Host or the shared runtime.

Please review `runtime/core/resource-access.cjs` and `runtime/registrations/shipdesk.json` together. The optional `available_until` on a parent relationship uses the virtual clock, includes the instant of expiry, and fails closed for an invalid timestamp. Without that parent check an already issued resource URI could outlive the label's print window. The [contract](../../../docs/environment-architecture.md) and [runtime access test](../../../runtime/tests/extensibility.test.cjs) accompany the change. The registration maps a label to the existing read-only `shipdesk.labels.get` permission. Infra agreement and independent maintainer acceptance are pending.
