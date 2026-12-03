# ShipDesk and USPS Click-N-Ship

[Scored pickup report](report/index.html) · [Four guide comparisons](manual.html) · [All five interactive workflows](../README.md)

The public [USPS pickup form](https://tools.usps.com/schedule-pickup-steps.htm) and ShipDesk's `/pickup` were opened before a booking at 1280 × 900. The repository's `gui-layout-compare` skill measured one live pair at **0.58** against its **0.50** threshold. Both show a single-column pickup form. USPS collects the address from the visitor. ShipDesk uses the sender's saved locations and additionally asks which eligible packages to collect. Its header and taller form sections account for much of the difference.

The other four live comparisons are N/A for these reasons. The [manual gallery](manual.html) pairs each ShipDesk screen with an official guide screenshot, as requested by the reviewer. Guide screenshots have no DOM or known browser viewport and do not receive a score.

| Workflow | Reason for the live-page exception | Official guide |
| --- | --- | --- |
| Prepare shipment | The recipient form opens inside the authenticated label-creation workspace. Both views show an address-book selection. | [Label Creation, p. 13](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Label%20Creation.pdf#page=13) |
| Compare postage | Service selection requires a signed-in sender and a parcel. These views show service choices. ShipDesk’s purchase confirmation is shown separately. | [Label Creation, p. 129](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Label%20Creation.pdf#page=129) |
| Shipping history | The list and label details require a sender’s purchased labels. The guide uses a label-number link. ShipDesk opens details below its paginated table. | [Shipping History, p. 30](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Shipping%20History.pdf#page=30) |
| Request a refund | The action requires an account with a purchased label. The guide places it inside label details. ShipDesk shows eligible labels on its refunds page. | [Shipping History, p. 41](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Shipping%20History.pdf#page=41) |

## Reproduction

Run the shared Web Host as in the [App README](../../README.md), install Python Playwright and use Chrome. From this layout directory run the following with the host's current access URL and origin:

```sh
skill=../../../../skills/env/skills/gui-layout-compare/scripts
python "$skill/layout_facts.py" reference.json --width 1280 --height 900 --shots shots-ref pickup=https://tools.usps.com/schedule-pickup-steps.htm
python "$skill/layout_facts.py" candidate.json --width 1280 --height 900 --shots shots-app --first "$ACCESS_URL" "pickup=$ORIGIN/pickup"
python "$skill/layout_compare.py" reference.json candidate.json --title "ShipDesk and USPS pickup scheduling" > layout-compare.txt
```
