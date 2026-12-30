# UnitHarbor catalogue and tenant history

The author [agreed to the scope revision](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/278#issuecomment-8142876521) and recorded it in commit `13aae8c` before collection. [Manifest](real-data.json) · [record labels](labels.json) · [source declarations](../../contribution/dataset.json) · [generated report](real-data-report.md) · [HTML](real-data-report.html).

| Kind | Source and label | Seed and limits |
| --- | --- | --- |
| Facilities | 7 mixed records | Published names, street addresses, hours, phones, ratings and review counts. Use the San Francisco facility page for its point and postal code. The six Sacramento ZIPs and approximate coordinates come from Census street matches. Local IDs and stock are simulated. |
| Unit offers | 74 mixed records, 74 captured | Preserve dimensions, door, access features, advertised online and in-store amounts, four-month discount, waived lock where advertised and $29 administration fee. Replace IDs and physical inventory. One assignable unit per offer is simulated. |
| Earlier pricing | 1,702 filled monthly views | Carry each of the 74 December offers back to each of the preceding 23 months. These views are computed for the audit, not extra inventory or independent observations. Earlier searches returned undated or recently indexed prices. No verified historical series was available. |
| Reservations and rentals | 8 and 8 synthetic | No tenant agreements or holds are public. The local operator freezes terms at checkout. |
| Ledger and payments | 199 and 213 synthetic | Private account balances, allocations and decisions. Published offers determine charges. A $15 lock when not waived is a simulation assumption. |
| Completion reports, changes and events | 4, 36 and 209 synthetic | Private move-outs, contact and access edits and operator events. |

## Sample and provenance

The December 1 reference listed 69 San Francisco-area facilities. This is a small California sample, not a full San Francisco inventory. The seven selected pages cover one San Francisco and six Sacramento locations with a uniform published 6 AM–10 PM access schedule, a matching zero-mile rating and four-month offers. The [San Francisco](https://www.publicstorage.com/self-storage-ca-san-francisco) and [Sacramento](https://www.publicstorage.com/self-storage-ca-sacramento) public directories are discovery points. We examined indexed results for 16 facility pages across the two searches and retained seven matching extracts. The local set contains 74 qualifying advertised rows. All three vehicle listings are included. No additional rows were synthesized to meet a minimum. The operator does not publish a combined unit count for this cross-city subset.

The [site terms](https://www.publicstorage.com/terms-and-conditions/terms-and-conditions.html) restrict automated collection and reuse. Seven local files (30,247 bytes) contain selected lines from indexed results. Hashes cover these extracts. The [three examples](examples/) pair those lines with the runtime rows. Their source side is a transcription. The [San Francisco property](https://www.publicstorage.com/self-storage-ca-san-francisco/396.html) and city directory served as limited first-party checks. The corpus lacks first-party full-page pairs, complete cities, a Sacramento denominator and permission to redistribute the operator's images. The product advertises over 4,600 locations nationally per the [review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/278#issuecomment-8072352596). No national coverage is claimed. Commercial fields are declared in public_fields. No private source fields were collected, so the identifier scan has zero search terms. [Maps](maps.json) · [Image credits](../../gui/photos/CREDITS.md).

## Reproduction

Run `node apps/unitharbor/tests/catalogue.cjs` to compare the [audit projection](audit-seed.json) against the runtime seed and eight histories. The 1,776 offer-month views contain 74 observations and 1,702 filled months. Only 1/24 of these time series rows is observed. Runtime selection is 74/74. [Filter counts](../catalogue.json) include 24 small, 23 medium, 27 large, 46 ground-floor, 25 elevator, 24 drive-up and 12 climate-controlled offers. Parking, 24-hour access and multiple dimensions fall below five. One history bundle is 50,140–51,467 bytes against a 2 MiB limit. The audit is a separate projection. [Private coverage](../coverage.json) spans 24 months through December 2026 Pacific.

Using the upstream [env-real-data skill at 43bb3f3](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/tree/43bb3f3ab2cf2c48863205ce97470c325d1ab6ca/skills/env/skills/env-real-data), set SKILL to its scripts directory and run from the App repository root.

```sh
node apps/unitharbor/tests/catalogue.cjs
python3 "$SKILL/check_real_data.py" --app apps/unitharbor --html apps/unitharbor/evidence/data/real-data-report.html
```

The contributor ran `collect_stats.py --app apps/unitharbor --raw .artifacts/index-facts --parsed .artifacts/index-facts/parsed.jsonl --write` before the check. Repeating the raw scan requires the private local extracts.
