# Cooking a meal across the browser and MCP

The driver opens a fresh Mina household at 18:45 Pacific, measures no state through browser storage, and reads or changes business records over a separate Agent MCP connection. Infra advances the virtual clock when the test needs a due timer. Each browser write's request ID, operation, result and version are captured from the same-origin Web Host receipt. [Driver](../../scripts/run_browser.cjs) · [Ordered results and receipts](interaction.json)

| Stage | Browser action | Authoritative check |
| --- | --- | --- |
| Open the meal | Follow Timeline and Cook, use Back and Forward, and reload the addressed dinner. | All three actually running steps return after reload. The access fragment is consumed. |
| Adjust a live timer | An Agent extension adds two minutes to the salmon timer. Refresh, then add another minute in the GUI. | Agent MCP returns the same timer ID, two revision increments, three added minutes and retained equipment occupancy. [Active timer](01-active-timer.jpg) |
| Revise the plan | Change the meal name, discard the first preview, and try to confirm a second preview after another Agent extension. Preview the current state and confirm. | Discard preserves the old name. The stale write returns its error receipt. The new confirmed name and timeline persist. [Revised ticket](02-revised-ticket.jpg) |
| Build a meal | Open the recipe selector, inspect the published menus, choose lemon butter, override a duration, confirm, then cancel the meal. | All 18 referenced photographs decode in Chrome. The new session stores the eight-minute override and retains its canceled status. [Recipe picker](03-recipe-picker.jpg) |
| Reconcile a correction | Record the salmon bake start as 18:45 instead of 18:44. Open its log, filter saved meals to salmon on 30 November and clear the filters. | Compare the corrected start and its previous value with the separate Agent session read and GUI receipt. [Log screenshot](04-cooking-log.jpg) · [Exact replay record](log-replay.json) |
| Serve rice | At 19:10 acknowledge the due rice timer, finish reported steps, start and finish its final fluff, mark ready, and record service. | The Agent read returns the dish's readiness and serving timestamps. [Serving record](05-served-dish.jpg) |
| Reopen on mobile | Visit all four dinner routes directly at 390 × 844. | Each renders the addressed dinner without horizontal document overflow. The ticket table scrolls within its own region. [Mobile log](06-mobile-log.jpg) |
| Inspect references | Look up the salmon source fact, quinoa serving information and photographer credits through the normal controls. Distinguish the two rice recipes by their source menus. | The displayed records come from the same household recipe catalog. Local credits open in a separate tab. |
| Drop or retain dishes | Remove an unsaved selection, confirm a two-dish meal, and drop its unstarted rice. Attempt a drop on salmon already cooking. | The new meal records the dropped dish. The original meal disables removal and a direct conflicting call returns the unchanged version. |
| Reopen read-only | Reset the same isolated run to the observer policy, preview the meal and inspect ongoing work. | Confirmation is disabled and write controls are absent. A direct cancel over Agent MCP returns a denial without a revision change. |

The desktop viewport is 1440 × 900. Layout comparison uses a separate fresh run, so the mutations above never alter the matched screenshots. [Measured pages](../layout/README.md)
