# ShipDesk v1 verification

This is the first runnable delivery for PR #277. The implementation at `4fd93870921ff056acf7eae54e478dce4068b459` uses PALE runtime 1.6.0 and Core API 1.2.0. The 42 App files, resource registration and shared resource-access file were compared byte-for-byte with the published Git objects. The verifier reports include the App package SHA-256. The approved proposal is at `1574993f630af8fe02381afddceeb3debeac44a5`.

## Reproduce

Start from this revision in a clean checkout with LF line endings. The app needs no installed npm packages for the stdio interface. Start the browser app with the command in the [ShipDesk README](../../apps/shipdesk/README.md). The checks below create temporary state and use the synthetic fixtures.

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

The reports are contributor-run verification. Independent maintainer reproduction, a side-by-side USPS reference screenshot review, human assessment of synthetic-history realism and two model-agent smoke trials remain for final acceptance. The browser and MCP tests use scripted clients. An exploratory Windows run of the upstream suite also encountered host-specific failures, including its POSIX diagnostic-file permission assertion. The full Linux reproduction results are provided above.
