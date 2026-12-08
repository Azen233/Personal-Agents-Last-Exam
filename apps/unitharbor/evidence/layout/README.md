# Facility-search layout

Source: [public San Francisco facility results](https://www.publicstorage.com/self-storage-ca-san-francisco), captured 2026-12-01 Pacific. Candidate: UnitHarbor's initial Find Storage page with tenant-01 in the `new` fixture, run `unit-web`. The dynamic loopback origin is recorded in candidate.json. No signed-in customer or personal session was used on the reference site.

App commit `e3c308076c6870cf53ea18d4f226620eb6bdacd5`; shared Web Host v1 / runtime 1.6.0. Reference and candidate were measured in headless Google Chrome 158.0.8127.37 at 1280 × 900, scale factor 1, 1200 ms settle. Tool revision: upstream `40393ae0b3678ed39435542f184b6b4c48c08ea4`, `skills/env/skills/gui-layout-compare/scripts`.

From the repo root, set TOOL to that scripts directory and OUT to apps/unitharbor/evidence/layout. Install Python Playwright and the repository's Node dev dependencies. Run:

```sh
python "$TOOL/layout_facts.py" "$OUT/reference.json" find=https://www.publicstorage.com/self-storage-ca-san-francisco --width 1280 --height 900 --shots "$OUT/shots-ref"
LAYOUT_FACTS="$TOOL/layout_facts.py" node apps/unitharbor/tests/browser.cjs .artifacts/unit-screens
python "$TOOL/layout_compare.py" "$OUT/reference.json" "$OUT/candidate.json" --title "UnitHarbor facility search" > "$OUT/layout-compare.txt"
```

The browser driver uses uv with Python Playwright to invoke layout_facts for the candidate. It supplies the ephemeral Host session through `--first`, then measures the clean root URL with `--shots`. [Comparison text](layout-compare.txt) · [report with screenshots](report/index.html). The public search pair scored **0.62** at 1280 × 900, up from 0.53. Both views have two columns. The list rows measure 690 × 165 px in UnitHarbor and 698 × 173 px in the reference. The reference has a live map and more photography (26% image coverage versus 3%). UnitHarbor has a feature filter, price sorting and three [licensed facility photographs](../../gui/photos/CREDITS.md). The catalog is fictional.

## Signed-in states submitted for N/A agreement

On December 7, 2026 Pacific, a fresh signed-out Chrome session reached these public access forms. [Observed URLs, page titles, input requirements and timestamps](access.json). Each comparison below would need a consenting customer's redacted full-page capture of the corresponding business state. Login pages and help pages were excluded from layout scoring.

| Workflow | Implementation | Observed access requirement |
| --- | --- | --- |
| Reservation and eRental | [Open reservation](../screens/02-reservation.png) · [Review](../screens/02-checkout.png) | [Access Your Reservation](https://www.publicstorage.com/access-reservation) asks for a reservation number and the matching email or phone number. |
| Storage Units and gate access | [Tenant unit](../screens/03-storage.png) | The account menu's Log In link opened [tenant authentication](https://www.publicstorage.com/lease/sign-elease), requiring a username and password. The unit, access times and authorized users are tenant records. |
| Payments | [Charge, credit and allocated attempts](../screens/04-payments.png) | [Pay Bill](https://www.publicstorage.com/simplified/bill-pay/login) requires a phone number and ZIP code. A statement with past allocations additionally needs the tenant's ledger. |
| Move Out | [Closed rental](../screens/05-moveout.png) | The [tenant portal](https://www.publicstorage.com/lease/sign-elease) requires login and a real rental to expose notice, inspection or closure state. No live notice was submitted. |
