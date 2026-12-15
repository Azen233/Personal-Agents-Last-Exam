# UnitHarbor catalogue and tenant history

The author [agreed to the scope revision](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/278#issuecomment-7719349795) and recorded it in commit `05b654b` before collection. [Manifest](real-data.json) · [record labels](labels.json) · [source declarations](../../contribution/dataset.json) · [generated report](real-data-report.md) · [HTML](real-data-report.html).

| Kind | Source and label | Seed and limits |
| --- | --- | --- |
| Facilities | 7 mixed public records observed December 14, 2026 Pacific | Access hours, star averages and review counts from each property's zero-mile entry. Invented names, shifted street, locality, ZIP and identifiers. No listing links. |
| Unit offers | 71 mixed records, 74 captured | Preserve dimensions, door, access features, advertised online and in-store amounts, four-month discount, waived lock where advertised and $29 administration fee. Replace IDs and physical inventory. One assignable unit per offer is simulated. |
| Earlier pricing | 1,633 filled monthly views | Carry each of the 71 December offers back to each of the preceding 23 months. These views are computed for the audit, not extra inventory or independent observations. Earlier searches returned undated or recently indexed prices. No verified historical series was available. |
| Reservations and rentals | 8 and 8 synthetic | No tenant agreements or holds are public. The local operator freezes terms at checkout. |
| Ledger and payments | 199 and 213 synthetic | Private account balances, allocations and decisions. Published offers determine charges. A $15 lock when not waived is a simulation assumption. |
| Completion reports, changes and events | 4, 36 and 209 synthetic | Private move-outs, contact and access edits and operator events. |

## Sample and provenance

The December 1 reference listed 69 San Francisco-area facilities. This is a small California sample, not a full San Francisco inventory. The seven selected pages cover one San Francisco and six Sacramento locations with a uniform published 6 AM–10 PM access schedule, a matching zero-mile rating and four-month offers. The [San Francisco](https://www.publicstorage.com/self-storage-ca-san-francisco) and [Sacramento](https://www.publicstorage.com/self-storage-ca-sacramento) public directories are discovery points. We examined indexed results for 16 facility pages across the two searches and retained seven matching extracts. The local set contains 74 qualifying advertised rows. Three vehicle listings were excluded. The operator does not publish a combined unit count for this cross-city subset.

The [site terms](https://www.publicstorage.com/terms-and-conditions/terms-and-conditions.html) restrict automated access. We used public search-index results. The seven local files (30,247 bytes total) are selected lines from indexed pages, not complete HTML or MHTML. Page hashes refer to these extracts. The three drawn [examples](examples/) show the saved factual lines with listing identity omitted beside the normalized records. They are text comparisons, not screenshots of the original site design. No customer accounts, reviews, real contacts or proprietary facility photos are distributed. The scan checked 21 source terms and found zero matches. [Image credits](../../gui/photos/CREDITS.md).

## Reproduction

Run `node apps/unitharbor/tests/catalogue.cjs` to compare the [audit projection](audit-seed.json) against the actual shared seed and eight generated histories. It expands the fixed historical pricing assumption by month, qualifies private IDs by tenant and table, and checks the current catalogue independently. The checker counts 1,704 offer-month rows versus 74 observed offers. Its resulting share above 100% reflects repeated historical views. The actual selection is **71/74**. [Current counts](../catalogue.json) are 24 small, 23 medium, 24 large, 43 ground-floor, 25 elevator, 21 drive-up and 12 climate-controlled. Each individual history bundle is below 50 KiB. The audit projection is never loaded as a tenant bundle. The initial smoke date is November 14, 2026 Pacific, and full histories end December 31 Pacific. See [private coverage](../coverage.json) for all 24 months and gaps.

Using the upstream [env-real-data skill at ee1be4b](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/tree/ee1be4bf7f991443a531f49180a6b27f900ba746/skills/env/skills/env-real-data), set SKILL to its scripts directory and run from the App repository root.

```sh
node apps/unitharbor/tests/catalogue.cjs
python3 "$SKILL/check_real_data.py" --app apps/unitharbor --html apps/unitharbor/evidence/data/real-data-report.html
```

The contributor ran `collect_stats.py --app apps/unitharbor --raw .artifacts/index-facts --parsed .artifacts/index-facts/parsed.jsonl --write` before the check. Repeating the raw scan requires the private local extracts.
