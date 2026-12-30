# UnitHarbor workflow inventory

[Review and requested functions](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/278#issuecomment-8072352596) · [Coverage and sources](data/record-kinds.md) · [Access evidence](layout/README.md) · [Tests](../tests/browser.cjs)

This inventory covers the review, archived search results and public help flows. It cannot establish completeness across live pages or accounts. The three browser runs exercise the local App only.

| Entry point | Local behavior | Remaining difference or evidence needed |
| --- | --- | --- |
| Header and footer | Phone for the displayed location, Pay Bill, account shortcuts, Locations and Size guide | No live account creation or phone service. Footer reference capture ends above the footer. |
| Locations | United States, California, city search and individual deep links | One SF and six Sacramento properties. No complete state or city feed. |
| Find Storage | Address, ZIP, city, counts, first three matches per card, view all, holds, sort by price, rating and approximate distance | Distance uses first matched property as origin. No customer geolocation. |
| Map | Search and detail use clickable projected markers over Census roads | Static layers with approximate points. No route planning. |
| Facility | Address, hours, telephone, units, fees, promotions, availability, directions and review summary | Address and coordinates only. Ratings and counts are public. No review text or rights to site-specific photos. Licensed corridors are explicitly illustrative. |
| Types and size guide | Dimensions, bands, elevator, ground, climate and drive-up, parking for cars, boats and RVs, deep links from guide | Business suggestions use features. 24-hour filter explains no qualifying site. See [minimum checks](catalogue.json). |
| Reservation and checkout | Date, free hold, change, cancellation, terms, assignment, payment and credit | Need approved reservation capture in the same state. |
| Storage Units | Contact edits, authorized people, gate hours and simulated access | Need authorized unit, user list and gate views. |
| Payments | AutoPay, statements, failed and pending attempts, manual payment | Need authorized ledger and AutoPay views. |
| Move Out | Notice, checklist, report, closure | Need authorized notice and closed-unit views. |

No external reservation, contract, payment or account change was made. The four authenticated comparisons were reopened by this review. Help articles and access forms do not count as measured pairs.
