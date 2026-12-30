# Facility-search layout

Source: [public San Francisco facility results](https://www.publicstorage.com/self-storage-ca-san-francisco), captured 2026-12-01 Pacific. Candidate: UnitHarbor's initial Find Storage page with tenant-01 in the `new` fixture, run `unit-web`. The dynamic loopback origin is recorded in candidate.json. No signed-in customer or personal session was used on the reference site.

App commit `6b76cd2139b821c21871e6e170ebd911a2012803`; shared Web Host v1 / runtime 1.6.0. Reference and candidate were measured in headless Google Chrome 158.0.8127.37 (reference) and 159.0.8154.113 (candidate) at 1280 × 900, scale factor 1, 1200 ms settle. Tool revision: upstream `40393ae0b3678ed39435542f184b6b4c48c08ea4`, `skills/env/skills/gui-layout-compare/scripts`.

From the repo root, set TOOL to that scripts directory and OUT to apps/unitharbor/evidence/layout. Install Python Playwright and the repository's Node dev dependencies. Run:

```sh
python "$TOOL/layout_facts.py" "$OUT/reference.json" find=https://www.publicstorage.com/self-storage-ca-san-francisco --width 1280 --height 900 --shots "$OUT/shots-ref"
LAYOUT_FACTS="$TOOL/layout_facts.py" node apps/unitharbor/tests/browser.cjs .artifacts/unit-screens
python "$TOOL/layout_compare.py" "$OUT/reference.json" "$OUT/candidate.json" --title "UnitHarbor facility search" > "$OUT/layout-compare.txt"
```

The previous implementation `c986d0b` scored 0.61. The current [comparison](layout-compare.txt) and [paired screenshots](report/index.html) score 0.65 on one saved search reference, 12 of 13 facts compared. List rows measure 730 × 193 against 698 × 173. Images cover 12% against 26%. Three card metrics did not match. The candidate opens the California sample, while the reference is a San Francisco search. This is a structural comparison only. The local pages were tested at three widths. A new live side-by-side walk and same-state tenant pairs remain open.

## Signed-in comparisons reopened
On December 7, 2026 Pacific, a fresh signed-out Chrome session reached these public access forms. [Observed URLs, page titles, input requirements and timestamps](access.json). Each comparison below would need a consenting customer's redacted full-page capture of the corresponding business state. Login pages and help pages were excluded from layout scoring.

| Workflow | Implementation | Observed access requirement |
| --- | --- | --- |
| Reservation and eRental | [Open reservation](../screens/02-reservation.png) · [Review](../screens/02-checkout.png) | [Access Your Reservation](https://www.publicstorage.com/access-reservation) asks for a reservation number and the matching email or phone number. |
| Storage Units and gate access | [Tenant unit](../screens/03-storage.png) | The account menu's Log In link opened [tenant authentication](https://www.publicstorage.com/lease/sign-elease), requiring a username and password. The unit, access times and authorized users are tenant records. |
| Payments | [Charge, credit and allocated attempts](../screens/04-payments.png) | [Pay Bill](https://www.publicstorage.com/simplified/bill-pay/login) requires a phone number and ZIP code. A statement with past allocations additionally needs the tenant's ledger. |
| Move Out | [Closed rental](../screens/05-moveout.png) | The [tenant portal](https://www.publicstorage.com/lease/sign-elease) requires login and a real rental to expose notice, inspection or closure state. No live notice was submitted. |
