# ShipDesk and USPS Click-N-Ship

[Scored pickup report](report/index.html) · [Four guide comparisons](manual.html) · [All five interactive workflows](../README.md)

The public [USPS pickup form](https://tools.usps.com/schedule-pickup-steps.htm) and ShipDesk's `/pickup` were opened before a booking at 1280 × 900. The repository's `gui-layout-compare` skill measured one live pair at **0.58** against its **0.50** threshold. Both show a single-column pickup form. USPS collects the address from the visitor. ShipDesk uses the sender's saved locations and additionally asks which eligible packages to collect. Its header and taller form sections account for much of the difference.

## Compare postage

At App commit `886f39ece7060740076344d0f1c9df0dc7252349`, Chrome 158 at 1280 × 900, the [price comparison](report/index.html) scored 0.76. On December 14, 2026 the [USPS calculator](https://postcalc.usps.com/) returned Mail Services for 97403 to 97032, 1 lb 1.64 oz (500 g), Package, December 14. Save that live results page using Chrome MHTML. ShipDesk shows the corresponding non-flat-rate options after confirming addresses, saving the default 500 g box with the same ship date and clicking Compare rates. Read /postage while the quote is open. Both pages list prices and delivery estimates. ShipDesk omits carrier-only options and uses estimated zones. For example USPS displayed $13.95 for Priority while the distance model returned $13.15. This is a layout comparison, not a price parity claim.

For a fresh run add `postage=file:///path/to/calc.mhtml` to the reference command below and `"postage=$ORIGIN/postage"` to the candidate command. The recorded pickup pair is retained from December 7. Only the filename of the local snapshot is recorded. No account, payment or shipment was required for this calculator.

## Four signed-in states accepted as N/A in the [December 9 review](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/277#issuecomment-7549785787)

On December 7, 2026 Pacific I opened the official [Click-N-Ship entry](https://cns.usps.com/) from [USPS online shipping](https://www.usps.com/ship/online-shipping.htm) in a new Chrome context. The entry returned HTTP 200, then the identity provider issued two redirects and the browser showed the Click-N-Ship sign-in screen. The [observed navigation chain](access.json) retains HTTP statuses and the page title with all query strings and fragments removed. The four workflows share that gate. No account, payment or shipment was created. Their matching states are documented individually below. A redacted same-state capture from a consenting account holder would allow further comparison.

| ShipDesk implementation at 1280 × 900 | Live access condition | Matching official state |
| --- | --- | --- |
| [Prepare a shipment](workflows/01-draft.png) | The recipient and address-book section follows sign-in. The public shipment landing page contains no sender workspace. | [Label creation, p. 13](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Label%20Creation.pdf#page=13) |
| [Compare postage](workflows/02-quote.png) and [confirm](workflows/02-confirmation.png) | The label purchase needs a signed-in parcel with origin, destination and package details. The public calculator cannot open that checkout. | [Service selection, p. 129](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Label%20Creation.pdf#page=129) |
| [Shipping history](workflows/03-populated-history.png) | Viewing label details requires the signed-in owner's existing shipment. Public tracking provides no label list or reprint action. | [History, p. 30](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Shipping%20History.pdf#page=30) |
| [Request a refund](workflows/05-request.png) | The [USPS refund instructions](https://www.usps.com/help/refunds.htm#cns) direct the owner to Shipping History and an eligible unused purchase. The public instructions expose no customer refund control. | [Refund action, p. 41](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Shipping%20History.pdf#page=41) |

The [workflow gallery](manual.html) links each original guide at its source. Only the live pickup pair has a score. Its candidate was recaptured at implementation `ca76da27ef9bfac4e16d6113a78769b0bdecddc1` using the same original pickup capture and viewport. The two-tier navigation retains ShipDesk's name and links only to implemented tools. See the [photograph licenses](../../gui/images/CREDITS.md).

## Reproduction

Run the shared Web Host as in the [App README](../../README.md), install Python Playwright and use Chrome. From this layout directory run the following with the host's current access URL and origin:

```sh
skill=../../../../skills/env/skills/gui-layout-compare/scripts
python "$skill/layout_facts.py" reference.json --width 1280 --height 900 --shots shots-ref pickup=https://tools.usps.com/schedule-pickup-steps.htm
python "$skill/layout_facts.py" candidate.json --width 1280 --height 900 --shots shots-app --first "$ACCESS_URL" "pickup=$ORIGIN/pickup"
python "$skill/layout_compare.py" reference.json candidate.json --title "ShipDesk and USPS pickup scheduling" > layout-compare.txt
```
