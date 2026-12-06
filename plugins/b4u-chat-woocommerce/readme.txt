=== B4U Connect – WhatsApp & AI Automation for WordPress ===
Contributors: b4uchat
Tags: whatsapp, woocommerce, ecommerce, automation, chat
Requires at least: 6.5
Tested up to: 7.1
Requires PHP: 8.1
Stable tag: 0.2.0
License: GPL-3.0-or-later
License URI: https://www.gnu.org/licenses/gpl-3.0.html

Connect WordPress and WooCommerce to b4u.chat for WhatsApp support, order updates and opted-in follow-ups.

== Description ==

B4U Connect includes an optional floating WhatsApp button, Gutenberg block, Elementor widget and shortcode. The WhatsApp button works without a B4U Cloud connection. WooCommerce is optional.

With an administrator-approved connection, the plugin queues permitted WordPress and WooCommerce events. B4U Cloud handles approved templates, WhatsApp delivery, business contacts, opted-in MCP access and cloud reporting. New site connections begin in test mode.

= External service =

This plugin uses https://b4u.chat after a site administrator explicitly initiates connection. B4U Cloud provides WhatsApp sending, templates, delivery status and recovery reporting. B4U Cloud sends messages through Meta’s WhatsApp Business Platform. Messages can incur B4U or Meta charges according to the connected service and plan.

The connection sends the site URL and a hashed site credential. Eligible events send a WhatsApp phone number, applicable order reference, payment/recovery/tracking link or refund value, or configured form contact name. Attributed purchases send the recovery identifier, currency and paid order total. Form integrations send only configured fields after an affirmative opt-in. The public button links to https://wa.me only when visitors choose to open the conversation.

Terms: https://b4u.chat/terms
Privacy: https://b4u.chat/privacy
Support: https://b4u.chat/support
WhatsApp policy: https://whatsappbusiness.com/policy/

== Installation ==

1. Upload and activate the release ZIP in Plugins. Composer is not needed for the release ZIP.
2. Open B4U Connect. To use the WhatsApp button, configure a public WhatsApp number under WhatsApp widget.
3. To use automation, select Connect b4u.chat and approve the site in your B4U Cloud workspace.
4. Return to WordPress and select Check connection. Keep the workspace in test mode for your first test order.
5. In B4U Cloud, connect your number and submit starter templates for Meta approval. Enable desired automations and live sending after testing.

A store needs working WordPress cron or a scheduled server runner to drain the queue on time. Use the Activity tab to verify processing. A site can continue to accept checkouts and form submissions when B4U Cloud is unavailable.

== Frequently Asked Questions ==

= How do I use a button in my content? =

Add the B4U WhatsApp Button block or Elementor widget, or insert [b4u_whatsapp]. Configure its phone number under B4U Connect.

= What data is retained locally? =

Site credentials are encrypted with keys derived from the WordPress salts. Encrypted cart snapshots expire after 48 hours. Queue items expire within seven days and remove their private payload after delivery or cancellation. Checkout preferences are available to WordPress privacy export/erase when a billing email was known at capture time. Contact B4U support for cloud data requests.

= What happens if I deactivate or uninstall? =

Deactivation stops the queue runner and retains data so reactivation can resume. Disconnect in B4U Connect before uninstalling to revoke the cloud credential. Uninstall deletes the settings and queue tables for the current site. Existing WooCommerce orders and their consent records remain governed by your WooCommerce retention settings.

== Changelog ==

= 0.2.0 =
* Adds WordPress-only installation with widgets and an administrator dashboard.
* Upgrades legacy site credentials and scheduled jobs in place.
* Adds the durable event queue, signed checkout recovery, and WooCommerce lifecycle events.
* Adds consented form integrations and scoped B4U Cloud reporting.
