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

Quotes use the [dated retail tables](fixtures/retail.json) in USD cents. The [source and model notes](POSTAL.md) explain zone estimation, dimensions, holiday handling and historical limits. The scenario tariff revision invalidates open quotes without inventing a price increase. Each dimension is 1–100 cm, actual weight is at most 30 kg and only regular parcel sizes are supported. Pickup closes at 08:00 UTC and print/handover at 18:00 UTC on the ship date. Open quotes expire after 15 minutes. Charge and credit are simulated.

The label preview and PDF retain a prominent “NOT VALID FOR POSTAGE” warning and an SD- test identifier. Neither can be used for mailing. Downloads use this identifier as the filename and contain no barcode.

After a quote expires, open its review link or confirm the expired quote to compare current rates for the original draft. The optional `quote_id` on `shipdesk.dashboard` with `view: "buy"` identifies an expired draft or an existing purchase. Comparing never charges postage. If handover has closed, edit the ship date first.

While a refund is pending, `shipdesk.history` and `shipdesk.labels.get` include `refund_requested_at` alongside the carrier status. The field disappears when the request is cancelled or decided.

A saved address refers to the seed catalog. The optional `display_name` on `shipdesk.address_save` is independent of the stable `saved_address_id`. The address book shows the catalog recipient and actual unit when no custom name is present. Purchase freezes both address IDs and their postal terms. For one matching purchase the route selector accepts either ordering or none. For multiple matches it orders by purchase time and sequence. The Infra connection supplies events and clock advances. A completed pickup records a visit. Only an explicit scan changes custody.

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

The registration maps PDF reads to the parent label permission. Direct resource reads also honor the optional relationship expiry checked against the runtime clock. The registration and shared access check require Infra review. Public USPS materials cited in the approved proposal informed workflows. Identities, street addresses and PDFs are synthetic. The shared reference catalog is available through shipdesk.dashboard with view postal and offset.

### Loading another starting situation

`node apps/shipdesk/fixtures/build.cjs missed-pickup` prints a complete seed, binding, policy and asset bundle. The other smoke fixtures are `ordinary`, `incomplete-address`, `awaiting-handover`, `refund-race` and `read-only`. For evaluation use, for example, `node apps/shipdesk/fixtures/build.cjs history 2 2025-07-01T00:00:00Z`. The sender number ranges from 1 to 6. Each UTC cutoff excludes purchases and carrier events at or after it. Loaded labels whose print windows have expired retain their receipts, file sizes and hashes. The history test loads each fixture through Infra, reads it through Agent MCP and reports the actual monthly distribution. A draft can fund one label only, including when two quotes are open. Use Ship again to create a separate draft. An approved refund voids printing and resource access. History accepts displayed dates and status text as well as raw values.

Supply the builder output to Infra `env.load_seed` with the current `expected_version` and a fresh `request_id`. `env.reset` restores that loaded seed, its clock and its asset bundle. `tests/support.cjs` shows how to open separate clients. To use an installed Chromium browser for the GUI test, set `SHIPDESK_BROWSER` to its executable path. All other checks use only Node built-ins and the public runtime.

## Recovering work in the sender portal

Refresh in the App retains unsaved shipment and pickup fields on the same form. A stale write still needs review and an explicit retry. Reloading the browser or leaving the page discards unsaved fields. Delete asks for confirmation. A purchased draft is locked for edits. Use Ship again to create a separate shipment. A tariff revision requires a fresh comparison. The final supported ship date is January 17, 2027. [Delivery calendar](POSTAL.md).
