# Public catalogue and private household records

The complete November 2026 [source edition](https://github.com/bell-kevin/convivium/blob/f0f0b1ed15a9ecf4b0572ecd68277a955bf7736d/src/lib/samples.ts) supplies one static catalogue. Download date and edition date are separate. The same file supports all three public kinds. Repeated dish names in different menus retain their separate preparations.

| Kind | Rows | Classification | Source and selection |
| --- | ---: | --- | --- |
| Menus | 3 | Real | Every option in the live sample selector |
| Recipes | 13 | Mixed | Every occurrence, original display names plus simulated appliance IDs and holding preferences |
| Facts | 33 | Real | Every ordered step, original name, duration, attention, equipment and temperature where present |
| Sessions | 240 | Synthetic | Historical household meals, including canceled sessions |
| Observations | 1,187 | Synthetic | Private reported step times |
| Servings | 448 | Synthetic | Dish-level outcomes |
| Corrections | 35 | Synthetic | Amended observations |
| Households | 3 | Synthetic | Account and kitchen ownership |

The simulation uses seed 351. The [monthly breakdown](../history-coverage.json) covers January 2025 through December 2026. The [private index](private-records.json) counts the union once across the six loads. Active test scenarios, runtime library copies and test writes are excluded from historical totals. The manifest's default count uses the plugin's top-level record enumeration of one baseline. The full catalogue appears in every household.

[Row labels](labels.json) · [Source file and digest](source-files.json) · [Source and generation manifest](../../contribution/dataset.json) · [Machine-readable selection](real-data.json)
