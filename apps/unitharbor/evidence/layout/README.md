# Facility-search layout

Source: [public San Francisco facility results](https://www.publicstorage.com/self-storage-ca-san-francisco), captured 2026-12-01 Pacific. Candidate: UnitHarbor's initial Find Storage page with tenant-01 in the `new` fixture, run `unit-web`. The dynamic loopback origin is recorded in candidate.json. No signed-in customer or personal session was used on the reference site.

App commit `c986d0b432f7f946e9c6b94eb878274703e0fe83`; shared Web Host v1 / runtime 1.6.0. Reference and candidate were measured in headless Google Chrome 158.0.8127.37 (reference) and 158.0.8127.109 (candidate) at 1280 × 900, scale factor 1, 1200 ms settle. Tool revision: upstream `40393ae0b3678ed39435542f184b6b4c48c08ea4`, `skills/env/skills/gui-layout-compare/scripts`.

From the repo root, set TOOL to that scripts directory and OUT to apps/unitharbor/evidence/layout. Install Python Playwright and the repository's Node dev dependencies. Run:

```sh
python "$TOOL/layout_facts.py" "$OUT/reference.json" find=https://www.publicstorage.com/self-storage-ca-san-francisco --width 1280 --height 900 --shots "$OUT/shots-ref"
LAYOUT_FACTS="$TOOL/layout_facts.py" node apps/unitharbor/tests/browser.cjs .artifacts/unit-screens
python "$TOOL/layout_compare.py" "$OUT/reference.json" "$OUT/candidate.json" --title "UnitHarbor facility search" > "$OUT/layout-compare.txt"
```

The previous comparison used App `e3c3080`, submitted as `c43b832`. This candidate was captured on December 14 at `02fc424`, identical to `c986d0b` except for the standalone event example. The PR submission links the exact evidence head. Set LAYOUT_PYTHON to a Python interpreter with Playwright or use python3. [Comparison](layout-compare.txt) · [Screenshots](report/index.html). The search scored **0.61** versus the prior 0.62. List rows are 730 × 145 versus 698 × 173. The reference includes a map (outside the approved scope), with 26% picture area versus 2%. The right column now offers size and feature filters, a size guide and price and rating controls. The search uses a sans-serif heading, a checklist and a fee notice. Unit rows compare published rates and lead to a single hold action. [Corridor photographs](../../gui/photos/CREDITS.md) are illustrative.

## Signed-in states accepted as N/A

On December 7, 2026 Pacific, a fresh signed-out Chrome session reached these public access forms. [Observed URLs, page titles, input requirements and timestamps](access.json). Each comparison below would need a consenting customer's redacted full-page capture of the corresponding business state. Login pages and help pages were excluded from layout scoring.

| Workflow | Implementation | Observed access requirement |
| --- | --- | --- |
| Reservation and eRental | [Open reservation](../screens/02-reservation.png) · [Review](../screens/02-checkout.png) | [Access Your Reservation](https://www.publicstorage.com/access-reservation) asks for a reservation number and the matching email or phone number. |
| Storage Units and gate access | [Tenant unit](../screens/03-storage.png) | The account menu's Log In link opened [tenant authentication](https://www.publicstorage.com/lease/sign-elease), requiring a username and password. The unit, access times and authorized users are tenant records. |
| Payments | [Charge, credit and allocated attempts](../screens/04-payments.png) | [Pay Bill](https://www.publicstorage.com/simplified/bill-pay/login) requires a phone number and ZIP code. A statement with past allocations additionally needs the tenant's ledger. |
| Move Out | [Closed rental](../screens/05-moveout.png) | The [tenant portal](https://www.publicstorage.com/lease/sign-elease) requires login and a real rental to expose notice, inspection or closure state. No live notice was submitted. |
