# B4U Connect for WordPress and WooCommerce

This is an in-place upgrade of the original 0.1.0 plugin. Keep the directory name `b4u-chat-woocommerce` and main file when installing over an earlier version. The WordPress plugin can run without WooCommerce or a B4U connection when only the WhatsApp button is needed.

## Deploying the cloud backend

Apply the original WooCommerce migration if those tables have not been installed. Then apply the B4U Connect upgrade migration before deploying the Next.js backend. The cloud endpoint remains /api/woocommerce and the workspace connection page remains /connect/woocommerce. An earlier 0.1.0 install can continue to use the same pairing and existing approved templates.

## Development

Use PHP 8.1 or newer, Composer and WordPress 6.5 or newer. Run `composer install` and use the locked dependency versions. Build an upgrade ZIP with `./build-release.sh /tmp/b4u-release b4u-chat-woocommerce`. This package retains the legacy WordPress plugin entry. Build a WordPress.org candidate for fresh installations with `./build-release.sh /tmp/b4u-release b4u-connect`. Its directory title and slug omit restricted trademarks. Install one package per site. The ZIPs contain the plugin files and Composer production dependencies only; the build uses Composer, Python 3, rsync and zip. Keep the libphonenumber and Composer dependency notices. Tests and PHP coding tools are for development.

The current WooCommerce minimum is 8.9 for the checkout opt-in API. The plugin reads and writes WooCommerce order metadata through WooCommerce CRUD.

## Delivery and attribution

The WordPress queue stores durable site events and rechecks order or cart eligibility immediately before forwarding a delayed event. WordPress cron or a host-managed WP-CLI runner must be operating. B4U Cloud checks opt-outs, template compatibility and stable event IDs before delivery. Requests with an uncertain Meta result are shown for manual review and are not automatically sent twice. Delivery statuses come from the Meta webhook.

Checkout recovery needs a separate opt-in. The signed link can restore standard products and variations into an empty cart. Recovery reporting counts paid online orders after a signed recovery click and only when a matching live reminder was accepted by WhatsApp. Results use the order total and currency and report gross attributed revenue. No revenue is counted for preview messages, unpaid orders, or the old unsigned recovery links.

## Integrations and limits

Form integrations require a field mapping and an explicit opt-in checkbox. Check each version and field mapping in staging before allowing sends. Paid form, booking and subscription add-ons may require the relevant license and installation. Plugins listed as detected with no active adapter do not transmit any data.

WordPress never holds WhatsApp or payment-provider tokens and offers no local billing or wallet. B4U Cloud owns WhatsApp delivery and billing. Its WordPress MCP tools provide reporting and eligible automation switches. A site administrator can separately enable remote catalog and order summaries, draft product creation, and inventory adjustments. Existing B4U Cloud campaigns, Google Sheets integration and Stripe billing remain managed from B4U Cloud. Appointment management and connections for Razorpay or Google Calendar are not included in this build.

See [readme.txt](readme.txt) for installation, privacy and retention details.
