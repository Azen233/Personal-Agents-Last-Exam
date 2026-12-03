# ShipDesk

ShipDesk models a fictional domestic postage counter. It uses the PALE 1.6.0 local runtime and Core API 1.2.0. From the repository root run:

```sh
node runtime/web/server.cjs --registry apps/shipdesk/registry.json --app shipdesk --run postage-demo --profile sandbox
```

To open the same Web Host directly on a populated shipping history, run:

```sh
node apps/shipdesk/examples/history-web.cjs 2 2026-12-31T23:59:59Z
```

Open the private URL it prints. The command uses an isolated temporary run. The optional arguments select sender 1–6 and the exclusive UTC cutoff. Ctrl+C closes the demo.

Open the access link printed by the host. In Prepare shipment, confirm both addresses, save the parcel and compare rates. Review a service and confirm the purchase, then download the synthetic PDF in Shipping history. Book pickup or preview and request a refund in their respective views. Refresh reads the same Agent MCP state. Use a fresh run with the scenario profile for read-only access. The Agent cannot call Infra operations.

Rates are integer USD cents. Ground, priority and express start at 420, 720 and 1290 cents. Add 45 cents per zone difference and 35 cents per started 500 g of billable weight. Billable grams are the larger of actual grams and cubic centimetres divided by five, rounded up. Envelope, box and tube surcharges are 0, 60 and 120 cents. The only tariff update accepts revision 1 to 2 under schedule `tariff-2026-12` and adds 50 cents. Each dimension is 1–100 cm, with a 30 kg billable limit. Estimates span 5–6, 3–4 and 1–2 calendar days respectively. Pickup closes at 08:00 UTC and print/handover at 18:00 UTC on the ship date. Open quotes expire after 15 minutes. Charge and credit are simulated.

A saved address refers to the seed catalog. Purchase freezes both address IDs and their postal terms. For one matching purchase the route selector accepts either ordering or none. For multiple matches it orders by purchase time and sequence. The Infra connection supplies events and clock advances. A completed pickup records a visit. Only an explicit scan changes custody.

Run the following checks from the repository root:

```sh
node --test apps/shipdesk/tests/business.test.cjs
node apps/shipdesk/examples/run.cjs
node runtime/cli.cjs verify --app apps/shipdesk --output .artifacts/shipdesk.json
node apps/shipdesk/tests/mcp.cjs
node apps/shipdesk/tests/transactions.cjs
node apps/shipdesk/tests/capacity.cjs
node apps/shipdesk/tests/history.cjs
npm ci
npx playwright install chromium
node apps/shipdesk/tests/browser.cjs .artifacts/shipdesk-browser
```

The registration maps PDF reads to the parent label permission. Direct resource reads also honor the optional relationship expiry checked against the runtime clock. The registration and shared access check require Infra review. Public USPS materials cited in the approved proposal informed workflows. All identities, tariffs, addresses and PDFs are synthetic.

### Loading another starting situation

`node apps/shipdesk/fixtures/build.cjs missed-pickup` prints a complete seed, binding, policy and asset bundle. The other smoke fixtures are `ordinary`, `incomplete-address`, `awaiting-handover`, `refund-race` and `read-only`. For evaluation use, for example, `node apps/shipdesk/fixtures/build.cjs history 2 2025-07-01T00:00:00Z`. The sender number ranges from 1 to 6. Each UTC cutoff excludes purchases and carrier events at or after it. Loaded labels whose print windows have expired retain their receipts, file sizes and hashes. The history test loads each fixture through Infra, reads it through Agent MCP and reports the actual monthly distribution. Equal parcel declarations in different drafts are valid for duplicate-postage scenarios.

Supply the builder output to Infra `env.load_seed` with the current `expected_version` and a fresh `request_id`. `env.reset` restores that loaded seed, its clock and its asset bundle. `tests/support.cjs` shows how to open separate clients. To use an installed Chromium browser for the GUI test, set `SHIPDESK_BROWSER` to its executable path. All other checks use only Node built-ins and the public runtime.
