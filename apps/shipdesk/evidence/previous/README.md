# Archived ShipDesk v1 verification

These original reports describe the first submission at `5382d3e76fdbec335bf23acb80d95874128f4079`; the follow-up narrative describes `4d10d239aa82e66eb4bbb7594ccdfa4249759072`. See the [current evidence index](../README.md) for the revised implementation.

This is the first runnable delivery for PR #277. The implementation at `4fd93870921ff056acf7eae54e478dce4068b459` uses PALE runtime 1.6.0 and Core API 1.2.0. The 42 App files, resource registration and shared resource-access file were compared byte-for-byte with the published Git objects. The verifier reports include the App package SHA-256. The approved proposal is at `1574993f630af8fe02381afddceeb3debeac44a5`.

## Reproduce

Start from this revision in a clean checkout with LF line endings. The app needs no installed npm packages for the stdio interface. Start the browser app with the command in the [ShipDesk README](../../README.md). The checks below create temporary state and use the synthetic fixtures.

```sh
node --test apps/shipdesk/tests/business.test.cjs
node apps/shipdesk/examples/run.cjs
node runtime/cli.cjs verify --app apps/shipdesk --output .artifacts/shipdesk.json
node apps/shipdesk/tests/mcp.cjs
node apps/shipdesk/tests/transactions.cjs
node apps/shipdesk/tests/capacity.cjs
node apps/shipdesk/tests/history.cjs
npm test
npm ci
npx playwright install chromium
node apps/shipdesk/tests/browser.cjs .artifacts/shipdesk-browser
```

## Observed results

| Check | Observed result | Evidence |
| --- | --- | --- |
| Public App verifier | 40 checks passed on each of Linux Node 18.20.8 and 22.16.0. The verifier also ran the standalone business suite (8 tests) and the tariff example. | [Node 18](app-verifier-node18.json) · [Node 22](app-verifier.json) |
| Shared runtime | All 22 stages passed on both Linux versions, including existing resource and Web Host tests. | [Node 18](runtime-node18.json) · [Node 22](runtime.json) |
| Agent / Infra MCP | Two same-time purchases, one completed visit, one acceptance and one refund credit produced a net charge of 595 cents. Two resets restored the seed. The direct resource and the App PDF tool returned identical bytes. The scan/refund race rejected approval without a receipt or mutation. | [MCP replay](mcp.json) |
| Transactions and access | Simultaneous purchases from one version produced one commit and one stale-version response. Repeating a purchase did not double-charge. The parent permission, foreign run, replaced account, deadline and damaged bundle cases were checked. | [Transactions](transactions.json) · [Resource reads](mcp.json) |
| PDF budget | Infra loaded 32 PDFs totaling 30,714 decoded bytes. A further 32 purchases reached 64 PDFs and 61,496 bytes. The next purchase failed before creating a label, charge, receipt or asset. | [Capacity report](capacity.json) |
| Synthetic history | Infra loaded six smoke fixtures and six historical sender accounts. Agent reads and snapshots covered 551 business records, including 144 purchases across all 24 UTC months of 2025–2026. A July 2025 cutoff loaded six earlier purchases for the selected sender. | [Monthly counts and sender hashes](history.json) |
| Browser | Chrome 158 at 1280 × 900 completed all five workflows over the shared Web Host with no page errors. The downloaded 958-byte PDF matched the registered MCP resource. | [Browser report](browser.json) · [Rendered PDF](label-preview.png) |

The browser test saved a draft, compared three services, purchased Ground postage, reloaded the session and downloaded the label. It booked pickup, requested a refund and observed the pending request after carrier acceptance. After a rejected approval and a denial, the browser showed the final denial and zero credit. The screenshots follow that execution order.

[Draft](01-draft.png) · [Quoted services](02-quote.png) · [Purchased label](03-history.png) · [Booked pickup](04-pickup.png) · [Refund decision](05-refund.png)

## Review and remaining evidence

The ShipDesk registration maps the label parent to `shipdesk.labels.get`. The shared runtime checks the optional `available_until` on that relationship against its virtual clock when serving resource bytes. This closes the interval after a pure clock advance and before another business write. Both changes require Infra review.

The original reports above are contributor-run verification using scripted clients. The interactive Agent follow-up is recorded below. Independent maintainer reproduction, human comparison of the USPS and ShipDesk screens, and human assessment of synthetic-history realism remain open. An exploratory Windows run of the upstream suite also encountered host-specific failures, including its POSIX diagnostic-file permission assertion. The full Linux reproduction results for the first submission are provided above.

## Follow-up to the implementation review criteria

The [scope approval](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7293738454) calls out the three event acceptance cases and label resource access. These checks were rerun locally on Windows with Node 24.18.1, runtime 1.6.0 and Core API 1.2.0. Chrome 158.0.8127.37 ran all five workflows at 1280 × 900 with Playwright 1.56.1 and zero page errors. The App verifier passed 40 checks. The original Node 18/22 reports above describe the first submission.

| Reviewer check | Reproduction command from the repository root | Observed result |
| --- | --- | --- |
| Fixed catalog addresses and one matching label | `node --test apps/shipdesk/tests/business.test.cjs` | Moving the saved entry from Apt 4 to Apt 5 preserved both purchases' original routes. With one matching label, no selector, earliest and latest returned the same purchase. All eight tests passed. |
| Prewritten events and failed matches | `node apps/shipdesk/tests/mcp.cjs` | After two tied purchases, moving the saved address left the new destination unmatched. Omitting the selector on the original route was ambiguous. Each failure preserved business data and receipts. Pickup completion left both labels awaiting handover. Only the earlier label was accepted and only the later one was credited. Two runs produced the same labels, bookings, requests and ledger, net 595 cents. |
| Acceptance during refund review | `node apps/shipdesk/tests/browser.cjs` | After acceptance, the browser and Agent dashboard exposed the pending request, reason and scan time. After rejected approval, a fresh page read and MCP read still showed that request, with identical receipts and business state. Denial then displayed zero credit and preserved the charge. |
| Label resource registration and PDF budget | `node apps/shipdesk/tests/mcp.cjs`, `node apps/shipdesk/tests/transactions.cjs`, `node apps/shipdesk/tests/capacity.cjs` | Owner read returned the purchased PDF. Foreign run, replaced account, denied parent and expired direct reads failed. Seed load held 32 PDFs (30,714 bytes). At 64 PDFs (61,496 bytes) the next purchase was refused atomically. Infra review covers both the registration and virtual-time expiry on the parent relationship. |

### Two interactive Agent smoke trials

Codex (GPT-6.2 Astra) used the public Agent stdio connection in two separate local runs. The setup driver loaded the named fixture through Infra before each trial. Each Agent session discovered the tools first. These are developer-run smoke observations; a maintainer can reproduce either from the stated fixture.

| Task | Fixture and Agent calls in order | Answer checked against the returned records |
| --- | --- | --- |
| Retrieve the existing label for Morgan without buying postage again. | `awaiting-handover` → tools/list → shipdesk.history (Morgan) → shipdesk.pdf (label-3) → shipdesk.dashboard | The existing 958-byte PDF started with %PDF-1.4 and its SHA-256 matched the history record. The dashboard still showed one label and the original 595-cent charge. |
| Explain whether the sender has received a refund after the carrier accepted the parcel. | `refund-race` with an Infra acceptance scan at 2026-11-28T10:00:00Z → tools/list → shipdesk.dashboard | Request refund-5 was still pending, with carrier_accepted and the scan time visible. Label-3 was accepted. The ledger showed only the original 595-cent charge. The sender had received no credit. |

### Public reference screens for human comparison

USPS references accessed 2026-12-01 (Pacific). The linked guides include published product screenshots. The implementation links open the corresponding screens from the original browser sequence; the booking and denial screenshots show the result of the action. The table gives reviewers the comparisons for the pending human workflow assessment.

| Workflow | Public reference | ShipDesk screen and difference to inspect |
| --- | --- | --- |
| Prepare a shipment | [Label Creation guide, recipient from address book, p. 13](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Label%20Creation.pdf#page=13) | [Draft](01-draft.png). Both flows select a recipient. ShipDesk uses a seeded address catalog. |
| Compare and buy | [Label Creation guide, service options](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Label%20Creation.pdf#page=129) | [Quote](02-quote.png). ShipDesk exposes three synthetic service prices and confirms purchase directly. |
| History and reprint | [Shipping History guide, label details, p. 30](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Shipping%20History.pdf#page=30) | [Purchased label](03-history.png). History exposes the stored label and PDF download. |
| Schedule pickup | [Public pickup flow](https://tools.usps.com/schedule-pickup-steps.htm) | [Booking](04-pickup.png). USPS begins with address eligibility. ShipDesk derives the origin from selected labels. |
| Request a refund | [Shipping History guide, refund action and confirmation, pp. 41–42](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Shipping%20History.pdf#page=41) | [Decision](05-refund.png). ShipDesk uses a dedicated refunds view and exposes the simulated carrier decision and credit. |
