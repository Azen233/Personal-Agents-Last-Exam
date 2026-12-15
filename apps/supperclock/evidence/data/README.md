# SupperClock data evidence

[Record counts and provenance](record-kinds.md) · [Official checker output](real-data-report.md) · [Visual report](real-data-report.html) · [Photo credits](../../web/public/photo-credits.html) · [Row labels](labels.json)

## Reference product inventory

On 14 December 2026 the live sample selector exposed three menus. Its published application bundle matched the same asset in the source repository at commit `aed06618b6f60523c1e3d18f1af7acbaf50c81c2` byte for byte. The bundle SHA-256 was `97e80bea4d2a581c29c4a102510cae90385bdc7aa92cd5f288b1ee0f2f66d6bb`. The editor builds its sample selector from `sampleMeals()`. The source listing, the tests and the shipped assets revealed one built-in sample file. Personal entries in “My library” use the cook's browser storage. [Live product](https://cooktime.org/) · [Editor](https://github.com/bell-kevin/convivium/blob/aed06618b6f60523c1e3d18f1af7acbaf50c81c2/src/components/Editor.tsx) · [Local storage](https://github.com/bell-kevin/convivium/blob/aed06618b6f60523c1e3d18f1af7acbaf50c81c2/src/lib/storage.ts)

The published sample file at the 24 November commit and the file backing the live application had the same Git blob ID, `94e55691769a681f6bd5f26cfbebeaea734cdbeb`. SupperClock extracted every dish occurrence and all 33 ordered step timings, including attention, resource and oven settings where present. Public recipe titles identify the dishes. Operational instructions are independently worded. Kitchen-specific burner assignments and holding durations are labelled in each mixed record. [November source file](https://github.com/bell-kevin/convivium/blob/f0f0b1ed15a9ecf4b0572ecd68277a955bf7736d/src/lib/samples.ts) · [Live revision](https://github.com/bell-kevin/convivium/blob/aed06618b6f60523c1e3d18f1af7acbaf50c81c2/src/lib/samples.ts)

The reference product publishes oven settings and timing instructions. Food Hero contributed four additional recipes with printed nutrition panels. The Iowa Egg Council contributed the fifth recipe. The facts table includes the sources' original timing ranges plus serving size, weight, energy and protein from the four panels. Undated nutrition labels use the observation date. The three FDA entries report internal temperatures for fin fish, poultry and ground beef. Source images and complete publisher instructions stay in the local archive. [Food Hero quinoa](https://foodhero.org/recipes/stovetop-quinoa) · [Roasted roots](https://foodhero.org/recipes/roasted-parsnips-and-carrots) · [Couscous salad](https://foodhero.org/recipes/couscous-salad) · [Mashed potatoes](https://foodhero.org/recipes/mashed-potatoes) · [Scrambled eggs](https://iowaegg.org/recipe/scrambled-eggs/) · [FDA table](https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling)

Each photograph has its original title, creator, Commons file URL, individual licence link, source SHA-1, downloaded thumbnail SHA-256 and shipped WebP SHA-256. Six images are CC0, two public domain, eight CC BY 2.0 and two CC BY 4.0. Photo dates use the source file timestamp. Images illustrate identifiable preparations or serving suggestions. For example, the lemon-butter photograph depicts the sauce served with shrimp, and the roasted-roots photograph shows the carrots. Crops and resizing are recorded per image. [Catalogue of photographs](photographs.json) · [Photo credits](../../web/public/photo-credits.html)

## Reproducing the checks

Use the official scripts from PALE's `skills/env/skills/env-real-data/scripts` directory. With an older checkout, point `CHECKER` at that directory from current PALE main. The standard report rerun reads only committed evidence. Run the commands below from the repository root in a POSIX shell.

```sh
APP=apps/supperclock
CHECKER=skills/env/skills/env-real-data/scripts
python "$CHECKER/check_real_data.py" --app "$APP" --html "$APP/evidence/data/real-data-report.html"
```

To rebuild the report from the contributor's raw archive, set `RAW` to its directory outside the checkout. The source collector's optional `--download` flag fetches missing inputs over HTTPS. Mutable publisher pages and Commons metadata can change between requests. Their current hashes can be compared with the manifest before refreshing a snapshot. The archived photographs reproduced with Pillow 13.0.0 and libwebp 1.6.0. Local acquisition timestamps and source publication dates have separate fields.

```sh
python "$APP/evidence/data/collect_sources.py" --raw "$RAW"
python "$APP/evidence/data/prepare_evidence.py" --raw "$RAW" --parsed "$RAW/../supperclock-parsed.jsonl"
python "$APP/evidence/data/render_examples.py" --raw "$RAW"
python "$CHECKER/collect_stats.py" --app "$APP" --raw "$RAW" --parsed "$RAW/../supperclock-parsed.jsonl" --write
python "$CHECKER/check_real_data.py" --app "$APP" --html "$APP/evidence/data/real-data-report.html" > "$APP/evidence/data/real-data-report.md"
```

The upstream checker draws examples from the SHA-256 of the labels file. All three selected records come from the same published TypeScript source. The left panels display the actual saved lines with original line numbers, and the right panels display stored record fields. The source excerpts are credited under the original AGPL-3.0-only licence. [Green-bean step](examples/timing-roast-green-beans-3.png) · [Toppings](examples/toppings.png) · [Pico de gallo](examples/pico-de-gallo.png)
