# SupperClock record kinds

SupperClock collected its public reference data on 14 December 2026, Pacific time. The Convivium sample data comes from its 24 November edition. The two normalized seed views are the [public catalogue](../../data/catalog.json) and the [private history index](private-records.json). The private index covers January 2025 through December 2026 in America/Los_Angeles. Dated static recipe and image references retain their original source dates. [Scope agreement](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/351#issuecomment-7719395711)

| Record kind | Public | Time-sensitive public data | Source IDs | Collected locally | In seed | Real / mixed / filled / synthetic | Basis |
| --- | --- | --- | --- | ---: | ---: | --- | --- |
| Menus | Yes | No | meal-samples | 3 | 3 | 3 / 0 / 0 / 0 | Every reference product sample menu, with its published group of dishes |
| Recipe graphs | Yes | No | meal-samples, recipe-* | 18 | 18 | 0 / 18 / 0 / 0 | All 13 source menu occurrences plus five named supplementary recipes. Step wording, kitchen resources and holding times are modelled |
| Reference facts | Yes | No | meal-samples, recipe-*, label-*, fda-temperatures | 53 | 53 | 53 / 0 / 0 / 0 | 33 published step timings, 13 supplemental time values or ranges, four per-serving nutrition records and three internal temperatures |
| Photographs | Yes | No | image-* | 18 | 18 | 18 / 0 / 0 / 0 | One individually licensed dish or serving-suggestion photograph for each recipe |
| Sessions | No | — | household-simulation | — | 240 | 0 / 0 / 0 / 240 | A household's meal sessions are private |
| Step observations | No | — | household-simulation | — | 1,372 | 0 / 0 / 0 / 1,372 | Cook-reported timings belong to a session |
| Servings | No | — | household-simulation | — | 465 | 0 / 0 / 0 / 465 | Serving outcomes are household activity |
| Corrections | No | — | household-simulation | — | 39 | 0 / 0 / 0 / 39 | Changes to observations refer to a private session |
| Households | No | — | household-simulation | — | 3 | 0 / 0 / 0 / 3 | Household identities, kitchen settings and equipment are fictional |

The published source register includes full URLs, licences and collection timestamps. The local collection table reports unique saved pages and bytes **within each kind**. The same sample file supports menus, steps and recipes, so adding page counts across kinds counts it more than once. The photo rows refer to saved Commons metadata. The companion photograph manifest also records the image downloads and the derivative hashes. [Source register](../../contribution/dataset.json) · [Raw-file sizes and hashes](source-files.json) · [Selection and collection statistics](real-data.json) · [Per-file photo credits](photographs.json)

At the collection date the product offered three samples and 13 dish occurrences. Two rice recipes and two green-bean recipes have different steps, so each keeps its menu-specific ID. The five supplements are all of the additional recipes selected for the approved catalogue. The source-origin filter therefore has groups of 13, four and one. The report shows this as an advisory. All collected public records enter the catalogue. [Checker report](real-data-report.md)

In the application, each household partition receives the same public catalogue. The December fixture accumulates the earlier history, so the normalized index counts each private ID once. Timer deadlines, notices and an open session's in-progress state belong to that session. They are exercised through the clock and agent replay rather than represented as invented historical notifications. The authored smoke kitchens and simplified scheduling steps demonstrate edge cases and have their own fixtures. [History coverage](../history-coverage.json) · [Loaded seed checks](../history-replay.json)
