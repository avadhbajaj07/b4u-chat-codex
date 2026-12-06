<?php
/**
 * Remove B4U Connect data for the current WordPress site.
 *
 * @package B4UConnect
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

if ( function_exists( 'B4U\\WooCommerce\\connection' ) ) {
	// Another active B4U Connect package still owns the shared data.
	return;
}

global $wpdb;
wp_clear_scheduled_hook( 'b4u_connect_flush' );
foreach ( array( 'queue', 'carts' ) as $suffix ) {
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.DirectDatabaseQuery.SchemaChange -- Uninstall removes only B4U's local tables.
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . 'b4u_connect_' . $suffix ) );
}

foreach ( array(
	'b4u_woo_connection',
	'b4u_woo_last_event',
	'b4u_connect_schema',
	'b4u_connect_health',
	'b4u_connect_last_run',
	'b4u_connect_queue_issue',
	'b4u_connect_widget',
	'b4u_connect_form_mappings',
	'b4u_connect_addons',
	'b4u_connect_admin_email',
	'b4u_connect_stock_alerts',
	'b4u_connect_remote_management',
	'b4u_connect_recovery_coupon',
) as $b4u_option ) {
	delete_option( $b4u_option );
}
delete_transient( 'b4u_connect_alert_sent' );
delete_metadata( 'user', 0, '_b4u_connect_account_consent', '', true );
