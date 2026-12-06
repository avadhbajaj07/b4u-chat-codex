# b4u.chat for WooCommerce

Install and activate the ZIP in WordPress, then go to **WooCommerce → b4u.chat → Connect b4u.chat**. Sign in as a b4u.chat workspace administrator and approve the store. Return to WooCommerce and refresh its b4u.chat page.

New connections start in **Test mode**. WooCommerce queues opted-in order confirmations, pending online payment reminders, tracking updates, and explicitly requested checkout reminders. Background jobs use WooCommerce's Action Scheduler. An order reminder waits 30 minutes and checks whether the order still needs payment. A checkout reminder waits one hour and is cancelled when an order is placed from that WooCommerce session or the customer removes their reminder preference.

Test mode logs the events without sending WhatsApp messages. Open **b4u.chat → Integrations → WooCommerce** to see recent results. An owner or administrator can click **Submit starter templates** to send any missing templates to Meta for approval. Enable sending when the WhatsApp number is connected and the templates required for the store are approved.

| Event | Approved English (US) template | Category | Sample body |
| --- | --- | --- | --- |
| Order placed | `b4u_order_placed` | Utility | We received order {{1}}. Thank you. |
| Online payment pending | `b4u_payment_due` | Utility | Order {{1}} is awaiting payment. Pay securely at {{2}}. |
| Shipment tracking | `b4u_order_shipped` | Utility | Order {{1}} is on the way. Track it at {{2}}. |
| Checkout reminder | `b4u_checkout_abandoned` | Marketing | You asked us to remind you about your cart. Resume checkout at {{1}}. Reply STOP to opt out. |

Use numbered body parameters. A tracking extension must save an HTTPS tracking link to a supported order metadata field. Cart restoration includes product IDs, variations, and quantities. Product add-ons or other custom cart item fields may need additional support.

b4u.chat receives the eligible event, the recipient's number, the order reference when needed, and the payment, checkout, or tracking link when applicable. The WordPress plugin retains recovery links and cart snapshots for up to two days. The b4u.chat event log retains the event key, status, and Meta message ID for deduplication, without the customer's number or payment link. Customers may reply STOP to opt out of WooCommerce messages across their connected b4u.chat workspace.
