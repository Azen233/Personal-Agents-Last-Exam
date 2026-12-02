# Facility-search layout

Source: [public San Francisco facility results](https://www.publicstorage.com/self-storage-ca-san-francisco), captured 2026-12-01 Pacific. Candidate: UnitHarbor's initial Find Storage page with tenant-01 in the `new` fixture, run `unit-web`. The dynamic loopback origin is recorded in candidate.json. No signed-in customer or personal session was used on the reference site.

App commit `b2a938ebbcb6b694e8d125d47b803a5f6bc20c83`; shared Web Host v1 / runtime 1.6.0. Reference and candidate were measured in headless Google Chrome 158.0.8127.37 at 1280 × 900, scale factor 1, 1200 ms settle. Tool revision: upstream `a53babc328865678d04ca6d971ae7e4e0a3273ca`, `skills/env/skills/gui-layout-compare/scripts`.

From the repo root, set TOOL to that scripts directory and OUT to apps/unitharbor/evidence/layout. Install Python Playwright and the repository's Node dev dependencies. Run:

```sh
python "$TOOL/layout_facts.py" "$OUT/reference.json" find=https://www.publicstorage.com/self-storage-ca-san-francisco --width 1280 --height 900 --shots "$OUT/shots-ref"
LAYOUT_FACTS="$TOOL/layout_facts.py" node apps/unitharbor/tests/browser.cjs .artifacts/unit-screens
python "$TOOL/layout_compare.py" "$OUT/reference.json" "$OUT/candidate.json" --title "UnitHarbor facility search" > "$OUT/layout-compare.txt"
```

The browser driver uses uv with Python Playwright to invoke layout_facts for the candidate. It supplies the ephemeral Host session through `--first`, then measures the clean root URL with `--shots`. [Comparison text](layout-compare.txt) · [report with screenshots](report/index.html). All publicly comparable pairs scored: **Find Storage 0.53**, threshold 0.50. The original's results use a map/second column, images and narrower rows. UnitHarbor's approved textual catalog omits the map and uses three comparable size cards. Alignments near the left content edge and the top bar are closer than the row geometry. Checkout, tenant access, payments and move-out require a real reservation or tenant account. The [workflow index](../README.md) records those four N/A reference states and the implementation screenshots.
