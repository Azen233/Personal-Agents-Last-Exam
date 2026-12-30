# ShipDesk postal data

Run `node apps/shipdesk/tests/postal.cjs` at the repository root. It checks all eight table boundaries, row shapes, sample prices for all three services, fee and holiday cases, every purchase against its ledger and the checked-in monthly census. Use `--write` only to regenerate that census after an intentional data change. The App reads the local tables offline. Call `shipdesk.dashboard` with `{"view":"postal","offset":70}` for the first eight retail rows. Offsets 0–41 are places, 42–66 dates, and 67–69 service ranges. Each published row has a source ID and real provenance. Synthetic sender objects retain their own provenance.

## Collection and units

[Source manifest](contribution/dataset.json) records links and terms for the December 10, 2026 Pacific collection and December 29 calendar extension. Time is recorded to the day. For each [Notice 123](https://pe.usps.com/Archive/DMM), check the effective heading and the three **retail** tables before the commercial section. The [normalized data](fixtures/retail.json) stores a weight limit followed by zones 1–8 in integer USD cents. A suffix marks ounces, otherwise the unit is pounds. The fees array contains the amounts for length over 22 through 30 inches, length over 30, volume over two cubic feet and, where listed, cylindrical shape. Each edition contains 74 Ground Advantage, 70 Priority Mail and 71 Express weight rows. No flat rate, oversized, zone 9 or commercial prices are included.

| Effective from | Notice 123 | Ground / Priority / Express, zone 2, 500 g box (cents) |
| --- | --- | --- |
| 2024-10-06 | [notice-20241006](https://pe.usps.com/Archive/NHTML/DMMArchive20241006/Notice123.htm) | 990 / 1140 / 3380 |
| 2025-01-19 | [notice-20250119](https://pe.usps.com/Archive/NHTML/DMMArchive20250119/Notice123.htm) | 1005 / 1110 / 3375 |
| 2025-07-13 | [notice-20250713](https://pe.usps.com/Archive/NHTML/DMMArchive20250713/Notice123.htm) | 1005 / 1110 / 3375 |
| 2025-10-05 | [notice-20251005](https://pe.usps.com/Archive/NHTML/DMMArchive20251005/Notice123.htm) | 1045 / 1150 / 3485 |
| 2026-01-18 | [notice-20260118](https://pe.usps.com/Archive/NHTML/DMMArchive20260118/Notice123.htm) | 1065 / 1170 / 3475 |
| 2026-04-26 | [notice-20260406](https://pe.usps.com/Archive/NHTML/DMMArchive20260406/Notice123.htm) | 1150 / 1265 / 3755 |
| 2026-07-12 | [notice-20260712](https://pe.usps.com/Archive/NHTML/DMMArchive20260712/Notice123.htm) | 1150 / 1265 / 3755 |
| 2026-10-04 | [notice-20261004](https://pe.usps.com/text/dmm300/Notice123.htm) | 1200 / 1315 / 3895 |

The April archive path predates the April 26 effective heading. The last edition is bounded by the [published January 17, 2027 end date](https://pe.usps.com/pricechange/index). The October 2024 edition supplies opening rates for January 2025. The shared catalog preserves editions even when particular prices carry forward.

[GeoNames](https://www.geonames.org/) [US postal dump](https://download.geonames.org/export/zip/US.zip), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), SHA-256 `da37bbc5ae17612e5d2c98fec38884973a9214392f7c2c6eeddd6e2c4d5355b9`. Select US.txt fields 2, 3, 5, 10 and 11 (one-based) for the 42 ZIPs in [places](fixtures/places.json). Combine city and state and parse latitude and longitude. Names, street lines and apartment numbers are invented. No claim of deliverability.

## Limits of the model

* [DMM 608](https://pe.usps.com/Archive/NHTML/DMMArchive20260712/608.htm) supplies distance bands. The [zone chart](https://postcalc.usps.com/DomesticZoneChart) did not provide historical pair results here. ShipDesk uses same-prefix zone 1 and great-circle distance between available ZIP points otherwise. This approximation omits chart exceptions and official prefix centroids. Stored address zone is informational. The quote recomputes the pair.
* The simulation compares actual weight with rounded-inch dimensional weight above one cubic foot using divisor 166 and a tube factor of 0.785. It takes the higher length or shape fee, then adds applicable volume fees. No special contents, optional Sunday delivery or guaranteed arrival. The scenario revision expires quotes without changing the dated price. A simulated price is not valid postage.
* [USPS service ranges](https://www.usps.com/ship/mail-shipping-services.htm) and GeoNames are current snapshots. No dated route-specific standards or historical ZIP vintages were recovered. The simulation uses ordinary Monday–Saturday service, [2026 USPS holidays](https://about.usps.com/newsroom/events/?page=2), [2025 federal dates](https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/?year=2025) as proxies and the [January 9 suspension](https://about.usps.com/newsroom/statements/010725-usps-operating-status-for-national-day-of-mourning-jan-9-2025.htm). For the January 2027 delivery tail, [OPM dates](https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/?year=2027) January 1 and 18 are proxies. These two dates are outside the 24 history months. Rate coverage ends January 17 inclusive. No USPS prose, artwork or customer data is redistributed.

## Counting

The minimal seed exposes 1,790 public rows and no sender activity. Across six accounts count the shared catalog once. Of 2,318 distinct records, 1,790 are public (77.22%). Of 528 private records, zero are real. The 135 labels and 157 ledger entries reflect modeled charges or reversals. The other 236 are synthetic drafts, pickups and refunds. Nested scans are measured separately. The generator has no authorized private transaction archive. Only 76 distinct rate rows were used by the 135 purchased labels. The full tariff supports other user inputs.

In the manifest under `sources[0].generation.parameters.history.monthly`, available lists overlapping price editions and calendar dates. Never sum availability across months. The dated percentage counts only rows newly effective or occurring that month against UTC private activity. It excludes the 215 opening rows and 45 undated snapshot facts. Months without new public facts can therefore have 0% dated public records. Purchases are grouped by purchase month and joined to the edition for the ship date. Each generated bundle supplies its own sender, cutoff and actual counts.
