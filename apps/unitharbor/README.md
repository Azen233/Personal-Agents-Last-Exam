# UnitHarbor

A synthetic storage operator for finding a unit, completing a rental, managing access, paying rent and moving out. From the repository root:

```sh
node runtime/web/server.cjs --app unitharbor --registry apps/unitharbor/registry.json --run tenant-demo --profile sandbox
node runtime/cli.cjs verify --app apps/unitharbor --output .artifacts/unitharbor.json
node --test apps/unitharbor/tests/business.test.cjs
node apps/unitharbor/tests/integration.cjs
```

Open the Host's access link. Search for San Francisco or Sacramento. A city or postal code with no matching facility returns an empty list and the page displays “No facilities match this address or the selected features.” Reserve a type without charge, then review the exact unit, rate, agreement and payment in Reservations. Account details, contracts and statements are HTML views of JSON records. All prices are in USD cents in MCP and rendered in dollars in the GUI. The valid and declined tokens simulate synchronous checkout. Later payments require a separate operator result.

## Agent interface

Every operation below has the prefix `unitharbor.`. Three read tools serve the portal. Each action in the last column has two tools: a read-only `preview_<action>` on a projected copy and the named write tool to confirm it. Back discards a preview. The GUI confirms with the preview's returned version. Every write needs `expected_version` and `request_id`. The scenario policy exposes only reads and previews. The tenant binding owns the account; listing a person on a unit gives them no operator or management tools.

| Area | Reads | Confirm actions (writes) |
| --- | --- | --- |
| Find Storage | search, estimate, account | reserve (also replaces an open reservation) |
| Reservations | account | checkout, cancel_reservation |
| Storage Units | account | contact, people, gate, cancel_rental |
| Payments | account | payment, autopay |
| Move Out | account | notice, cancel_notice, report |

Inputs and exact schemas are in [tools.json](tools.json). Core runtime 1.6.0 / API 1.2.0 and Web Host v1 use upstream `40393ae0b3678ed39435542f184b6b4c48c08ea4` with App-local CSS and [licensed facility photographs](gui/photos/CREDITS.md). There are no sibling-App or live-service dependencies. The browser test uses the repository's Playwright lockfile.

## Billing, events and the clock

Rent is billed at midnight on the first in America/Los_Angeles. Facility access and the seven-day notice use the facility's own zone. Month-two credit is the first rent times the number of days preceding move-in divided by the days in that month, rounded down to cents. The accepted agreement retains its initial and regular rent, lock and setup charges, cancellation terms and next bill. A bare clock advance changes read projections. For a **persisted** snapshot of newly due rows, apply a successful write or business event first. The event handler materializes due boundaries before resolving its target.

| Record | Deterministic key; month is YYYY-MM in the billing zone |
| --- | --- |
| Monthly rent | `rent:<rental_id>:<month>` |
| Second-month credit, when nonzero | `credit:<rental_id>:<month>` |
| AutoPay attempt with unreserved rent due | `auto:<rental_id>:<month>` |

For example, an event can target `auto:rental-2:2026-12` before the December boundary has been persisted. A failed attempt releases its allocation. The customer may explicitly submit a fresh payment. Changing AutoPay applies to future rent; closing a rental preserves prior charges and submitted attempts. The operator supplies `payment_result`, `inventory_update`, `access_update` and `moveout_result` through Infra. The browser cannot apply operator decisions.

## Fixtures and evidence

`node apps/unitharbor/fixtures/build.cjs active` prints a loadable bundle and virtual clock. Other smoke setups are `new`, `lost-inventory`, `failed-autopay`, `access` and `moveout`. Use `history 1` through `history 8` for eight independent loadable seeds with the same public catalog and a tenant-specific ledger. An optional third argument is the exclusive transaction cutoff instant. The numbered deterministic generator stages only transactions strictly before that instant. Tenant identity, stock, lock cost when not waived, agreements and account transactions are simulated. The [catalogue audit](evidence/data/record-kinds.md) distinguishes observed and filled terms. The public workflow references in the [approved design](../../proposals/environment/unitharbor.md) were inspected on 2026-11-26 and inform the product workflow.

The [delivery evidence index](evidence/README.md) links browser sequences, the layout comparison and the coverage report. Submit fixtures through Infra `env.load_seed`. Reset restores the loaded baseline; export evidence before resetting. The author has confirmed availability for follow-up over the next 3–4 weeks.


## Revised catalogue scope

Scope accepted 2026-12-27 in PR #278 comment 8142876521, superseding the December 14 anonymization and earlier catalogue limits. Apply #633 to preserve published facility names, addresses, coordinates, phones, hours, ratings, review counts and offer facts. Target complete city inventories with thousands of offers, at least five records per filter, first-party source examples, product counts and a documented runtime sample within 2 MiB. Include parking, business and 24-hour access, facility pages, maps, location directory and size guide. Use only licensed photos and authorized account evidence. Tenant identities and transactions remain synthetic. Mark estimated historical terms as filled. Report actual coverage and access gaps separately. [Review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/278#issuecomment-8072352596) · [Scope confirmation](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/278#issuecomment-8142876521)

The runtime includes all 74 observed offers across seven published facilities, including three parking offers. The [function inventory](evidence/functions.md) records coverage gaps and pending account comparisons. The $29 administration fee and four-month promotions are sourced. A lock costs a simulated $15 unless the offer includes one. Rent in month five returns to the published in-store amount. Before December 2026 the same nominal prices are estimates. A lease retains the terms it accepted. [Monthly evidence and limitations](evidence/data/record-kinds.md).
