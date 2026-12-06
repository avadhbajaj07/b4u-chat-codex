<?php
/**
 * Plugin Name: B4U Connect – WhatsApp & AI Automation for WordPress
 * Description: Connect WordPress and WooCommerce to B4U Cloud for WhatsApp and automation.
 * Version: 0.2.0
 * Requires at least: 6.5
 * Requires PHP: 8.1
 * Author: b4u.chat
 * License: GPL-3.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-3.0.html
 * Text Domain: b4u-chat-woocommerce
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

// The upgrade and directory packages share settings and must run only once.
if ( function_exists( __NAMESPACE__ . '\\connection' ) ) {
	return;
}

const VERSION       = '0.2.0';
const PLUGIN        = __FILE__;
const GROUP         = 'b4u-chat';
const MIN_WC        = '8.9';
const ORDER_CONSENT = '_b4u_whatsapp_order_updates';

if ( is_readable( __DIR__ . '/vendor/autoload.php' ) ) {
	require_once __DIR__ . '/vendor/autoload.php';
}

require_once __DIR__ . '/includes/storage.php';
require_once __DIR__ . '/includes/connection.php';
require_once __DIR__ . '/includes/widget.php';
require_once __DIR__ . '/includes/integrations.php';
require_once __DIR__ . '/includes/admin.php';
require_once __DIR__ . '/includes/privacy.php';
require_once __DIR__ . '/includes/account-consent.php';

register_activation_hook( __FILE__, __NAMESPACE__ . '\\install_storage' );
register_deactivation_hook( __FILE__, __NAMESPACE__ . '\\pause_runner' );

add_action(
	'plugins_loaded',
	static function (): void {
		if ( defined( 'WC_VERSION' ) && version_compare( WC_VERSION, MIN_WC, '>=' ) ) {
			require_once __DIR__ . '/includes/woocommerce.php';
			require_once __DIR__ . '/checkout-recovery.php';
			require_once __DIR__ . '/includes/stock.php';
			require_once __DIR__ . '/includes/cod.php';
			require_once __DIR__ . '/includes/remote-management.php';
		}
	},
	20
);

add_action(
	'before_woocommerce_init',
	static function (): void {
		if ( class_exists( '\\Automattic\\WooCommerce\\Utilities\\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', PLUGIN, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', PLUGIN, true );
		}
	}
);
