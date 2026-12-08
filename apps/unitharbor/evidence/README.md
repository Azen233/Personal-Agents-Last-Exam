# UnitHarbor v1 evidence

Implementation [e3c3080](https://github.com/Azen233/Personal-Agents-Last-Exam/commit/e3c308076c6870cf53ea18d4f226620eb6bdacd5) implements the [approved plan](../../../proposals/environment/unitharbor.md) on the public runtime 1.6.0, Core API 1.2.0 and Web Host v1. These are contributor-side results. Independent maintainer reproduction and human workflow, reference and provenance assessment remain open.

## December 7 revision

The [implementation review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/278#issuecomment-7400878315) was reproduced against the tenant portal. The navigation test now checks Back, Forward, direct hash changes, reload and search-filter retention. Negative tests submit an empty name, a blank notice date and blank, negative, over-precision and over-balance payment amounts. All produce field feedback before a preview. The test checks the declined AutoPay attempt and the pending manual payment under the same charge. In a separately loaded history, it opens the first of 24 statement months and verifies the posted move-in payment.

[Linux verifier](verifier.json) · [Business tests](business.tap) · [Runtime stages](runtime.json) · [Photo credits](../gui/photos/CREDITS.md) · [Access observations](layout/access.json)

## Five browser sequences

Run `npm ci` at the repository root, install Chrome, then run `node apps/unitharbor/tests/browser.cjs .artifacts/unit-screens`. The [browser driver](../tests/browser.cjs) initializes an isolated tenant through Infra, drives the real Host over Agent MCP and checks the final state through a separate connection. Chrome 158.0.8127.37, Playwright 1.56.1, 1280 × 900, tenant-01. [Observed records](browser.json).

| Area | Ordered browser actions and result | Implementation screen | Reference and layout |
| --- | --- | --- | --- |
| Find Storage | Search an unknown city → visible no-match result → Bayhaven → choose move-in date → inspect the 5x10 estimate → confirm a free reservation. | [Find Storage](screens/01-find.png) | [Public facility results](https://www.publicstorage.com/self-storage-ca-san-francisco) · [side-by-side, 0.62](layout/report/index.html). Facility rows include licensed illustrative photographs. The second column offers price ordering and feature filters. |
| Reservations | Open reservation → review exact unit, agreement, charges and credit → confirm eRental → reload. Unit F1-201 was assigned. | [Reservation](screens/02-reservation.png) · [Checkout preview](screens/02-checkout.png) · [Converted rental](screens/02-rented.png) | N/A for a measured checkout pair: this state needs a real reservation. [Public reference instructions](https://help.publicstorage.com/manage-your-account/payments/pay-for-a-reservation). |
| Storage Units | Open unit after its local start → add Avery Lake → review and confirm the simulated gate command. | [Unit and access](screens/03-storage.png) | N/A for an authenticated tenant unit. [Authorized people reference](https://help.publicstorage.com/manage-your-account/account-management/edit-authorized-users). |
| Payments | Enable AutoPay → cross first-of-month boundary → operator declines payment → refresh → submit one manual retry, visible as submitted. | [Decline and retry](screens/04-payments.png) · [24-month history](screens/04-history.png) | N/A for a real tenant ledger. [AutoPay reference](https://help.publicstorage.com/manage-your-account/payments/manage-autopay). |
| Move Out | Give seven days' notice → advance to notice date → check empty, clean and lock removed → report completion → operator confirms → refresh shows closure and retained balance. | [Closed unit](screens/05-moveout.png) | N/A for real tenant notice and operator closure. [Move-out reference](https://help.publicstorage.com/rent-a-unit/rental-faqs/zzz-Vacating_Your_Storage_Unit_(Moving_Out)). |

The [layout README](layout/README.md) records capture commands, versions and differences. Open the HTML report from a checkout. The help links describe workflows; they were excluded from the layout score.

## Business and runtime checks

- `node --test apps/unitharbor/tests/business.test.cjs` covers quote retention, decline without assignment, consumed reservation, cancellation credit, inventory exhaustion, projection across DST, chronological billing, failure and retry allocations, restricted gates, notice rejection, resubmission and closure with outstanding rent.
- `node runtime/cli.cjs verify --app apps/unitharbor --output .artifacts/unit.json` runs discovery, role separation, seed load, event replay/conflict, reset and persisted reads. The public verifier passed 49 checks. The Linux Node 22.16.0 shared runtime suite passed 22/22 stages (`npm test`).
- `node apps/unitharbor/tests/integration.cjs` loads each fixture through Infra and reads it through Agent MCP. In two runs a competing checkout with the same version returned one commit and one stale-version response, then reset restored the baseline. A bare clock advance exposed a projected AutoPay attempt; a prewritten payment result materialized and posted that same ID on the next event.

## Coverage and provenance

[Coverage report](coverage.json) · [deterministic generator](../fixtures/build.cjs) · [import and calculation](../tests/integration.cjs). Eight loadable tenant seeds share a catalog of 18 units at three facilities. All transactions and catalog values are synthetic. The received November 2026 public references describe workflow and plausibility. The report counts each tenant/table/record ID once. It uses decision time for decided attempts and reports, closure time for closed rentals, otherwise the record's creation or effective time (`at`). These are occurrence dates in America/Los_Angeles. Monthly counts, represented dates, per-tenant totals, distinct dates, hashes and gaps are in the JSON. Smoke fixtures are excluded. Monthly billing activity accounts for the clustering of dates.

The explicit first-session cutoff test imports a history immediately before its first February payment outcome. The attempt is still submitted. The generator also includes contact revisions, authorized-person changes, failed payments with explicit retries and operator-confirmed move-outs.

## Interactive Agent smoke trials

Codex (GPT-6.2 Astra) used two separate stdio Agent connections. Infra initialized the fixtures. The model chose operations after reading the returned catalog or account.

1. **Hold a ground-floor Bayhaven unit for November 20 under $80 monthly, without paying.** In `new`, search returned a $69 upstairs option and a $74 ground-floor 5x5. Preview showed $113 due if rented and a $27.14 second bill. Confirming only the reservation produced `reservation-1`, zero rentals and zero ledger rows.
2. **Retry a failed monthly payment once and explain its status.** In `failed-autopay`, the Agent read a posted $73.50 move-in payment and a failed $52.90 December attempt. After preview and confirmation, `payment-4` was submitted. The ledger still showed $52.90 outstanding, all $52.90 reserved, and zero available for another payment.
