# Catalogue and household evidence

[Official data report](real-data-report.md) · [Visual report](real-data-report.html) · [Record kinds](record-kinds.md) · [Monthly private counts](../history-coverage.json) · [Seed load sizes](../history-replay.json)

Selection is exhaustive for the three menus, 13 dish occurrences and 33 steps. No recipe or photo sources from other sites remain. Source names and measurements come from [samples.ts](https://github.com/bell-kevin/convivium/blob/f0f0b1ed15a9ecf4b0572ecd68277a955bf7736d/src/lib/samples.ts) under [AGPL-3.0-only](../../web/public/AGPL-3.0.txt). SupperClock adds local burner assignments and preferences. All private household data is simulated. The 18 November-compatible default keeps the same public catalogue as both later replays. The [manifest](real-data.json) records the extraction and seed selection. The raw file stays outside the package.

Run the checker from the PALE repository root with the current env-real-data scripts.

```sh
APP=apps/supperclock
CHECKER=skills/env/skills/env-real-data/scripts
python "$CHECKER/check_real_data.py" --app "$APP"
```

For a full rebuild, place the pinned source as `samples.ts` in an otherwise empty directory `RAW` outside the repository. Verify its [SHA-256](source-files.json). The optional example renderer needs Pillow.

```sh
python "$APP/evidence/data/build_catalog.py" --raw "$RAW"
node "$APP/data/build-history.cjs"
python "$APP/evidence/data/prepare_evidence.py" --raw "$RAW" --parsed "$RAW/../parsed.jsonl"
python "$APP/evidence/data/render_examples.py" --raw "$RAW"
python "$CHECKER/collect_stats.py" --app "$APP" --raw "$RAW" --parsed "$RAW/../parsed.jsonl" --write
python "$CHECKER/check_real_data.py" --app "$APP" --html "$APP/evidence/data/real-data-report.html" > "$APP/evidence/data/real-data-report.md"
```

The checker-selected comparisons show [Green beans](examples/roast-green-beans.png), [their second step](examples/timing-roast-green-beans-2.png) and [the second Salmon step](examples/timing-salmon-2.png). Each panel credits the source edition.
