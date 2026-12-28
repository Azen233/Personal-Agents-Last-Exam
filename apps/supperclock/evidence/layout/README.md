# Page-by-page review

[Official comparison](report/index.html) · [Plain-text diagnostics](layout-compare.txt) · [Reference facts](reference.json) · [Candidate facts](candidate.json) · [Replay](../../scripts/capture_layout.py)

**0.88 average across 9 of 9 pairs.** Pass mark 0.50. Chrome 159.0.8154.113, 1440 × 900, en-US, Pacific time, 18:45 on November 30, 2026. Separate browser contexts open [Convivium](https://cooktime.org/) and the official local Web Host. The reference browser clock is fixed. The candidate uses the PALE clock. All entry points on Convivium are tabs from its home page. SupperClock uses /plan, /timeline and /cook.

| Pair | Shared state | Reference | Candidate | Score |
| --- | --- | --- | --- | ---: |
| plan | Three dishes, ten editable steps, 19:00 | [plan on Convivium](shots-reference/plan-64879f7d6b960a01909762d911a32d4582c20010c5641ee90278b644a9e3b525.jpg) | [plan on SupperClock](shots-candidate/plan-64879f7d6b960a01909762d911a32d4582c20010c5641ee90278b644a9e3b525.jpg) | 0.73 |
| library | Salmon dinner saved and reloaded | [library on Convivium](shots-reference/library-b718f1354f7247312eca086d9a024afe5fa717ddea5adeddd6f12bcf945b2e8c.jpg) | [library on SupperClock](shots-candidate/library-b718f1354f7247312eca086d9a024afe5fa717ddea5adeddd6f12bcf945b2e8c.jpg) | 0.73 |
| shared | Import notice, fresh 20:15 target | [shared on Convivium](shots-reference/shared-a4d26868017c0ccffe2efe50944ef4211834660cca834c6e9f86dec6a88246fa.jpg) | [shared on SupperClock](shots-candidate/shared-a4d26868017c0ccffe2efe50944ef4211834660cca834c6e9f86dec6a88246fa.jpg) | 0.93 |
| timeline | 18:24 first move, 19:00 service | [timeline on Convivium](shots-reference/timeline-94d192b3a326be1f019b71ef13ea5a367ffe939c5e9a88f1b270e53753d9569a.jpg) | [timeline on SupperClock](shots-candidate/timeline-94d192b3a326be1f019b71ef13ea5a367ffe939c5e9a88f1b270e53753d9569a.jpg) | 0.97 |
| cook | Roast, Trim beans and Steam off heat active | [cook on Convivium](shots-reference/cook-03fb94180aa0ff2c583d97bbb1fc6d84a6ba7df5bde3c267459bb9a9b8c9841b.jpg) | [cook on SupperClock](shots-candidate/cook-03fb94180aa0ff2c583d97bbb1fc6d84a6ba7df5bde3c267459bb9a9b8c9841b.jpg) | 0.86 |
| checked | First Now item checked, two remaining | [checked on Convivium](shots-reference/checked-e61a3d78c65133c7260c43e719d97c46e16bd50c64ee7800536cf14c6407a617.jpg) | [checked on SupperClock](shots-candidate/checked-e61a3d78c65133c7260c43e719d97c46e16bd50c64ee7800536cf14c6407a617.jpg) | 0.89 |
| empty | No dishes after clearing the library | [empty on Convivium](shots-reference/empty-2e1cfa82b035c26cbbbdae632cea070514eb8b773f616aaeaf668e2f0be8f10d.jpg) | [empty on SupperClock](shots-candidate/empty-2e1cfa82b035c26cbbbdae632cea070514eb8b773f616aaeaf668e2f0be8f10d.jpg) | 0.98 |
| holds | Four dishes, zero burners, warnings and holds | [holds on Convivium](shots-reference/holds-3b97260d76d3d7dfa0c66ca08ec5ac15c5ffaa595e654e3deb1b70565ed25b9c.jpg) | [holds on SupperClock](shots-candidate/holds-3b97260d76d3d7dfa0c66ca08ec5ac15c5ffaa595e654e3deb1b70565ed25b9c.jpg) | 0.95 |
| served | 18:40 target passed at 18:45 | [served on Convivium](shots-reference/served-8fe88bf015b53b37b5fa84dc726cd93aacca97f601185be11f5fb74fa3d77802.jpg) | [served on SupperClock](shots-candidate/served-8fe88bf015b53b37b5fa84dc726cd93aacca97f601185be11f5fb74fa3d77802.jpg) | 0.88 |

## Actions and differences

The driver clears the synthetic library row, loads each sample, tries all three time chips, adds a dish and steps, edits their fields, moves steps both ways and removes them. It changes all three kitchen counts, saves, loads, shares, opens the actual clipboard URL and deletes a saved record. It checks the Print invocation and separately creates an in-memory PDF, toggles notifications and screen wake on and off, checks a task and visits the three tabs at 390 px. The run never sends a job to a physical printer.

- Plan and library use the same ordered fields and step labels. SupperClock keeps its original wordmark, palette, timing history, picker and an extra log tab. The detector groups an entire 260 px editor where the reference has a 48 px row. In the empty state the actions sit under the prompt.
- The imported-meal notice sits below the tabs. The shared and regular timeline have similar frames. The 20:15 service and import notice identify the shared pair. Warnings and dotted tails identify the four-dish pair. SupperClock keeps its extra holding and report panels.
- The Cook content width is 616 px versus 530 px. SupperClock includes checkboxes beside future steps, a refresh action and links to observed sessions. The checked and served pairs differ in the count and hero. The diagnostics' cross-page suggestions reflect similar dimensions. The recorded actions and screen content establish the pairing.
- Convivium has no private observation archive. The agreed exception covers session reports and the cooking log. See [browser actions and MCP receipts](../browser/README.md).
