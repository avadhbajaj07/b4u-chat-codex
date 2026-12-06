<?php
/**
 * WordPress personal data export and erasure.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

/**
 * Calculate a site-scoped privacy lookup key for a known email address.
 *
 * @param string $email Email supplied by the WordPress privacy workflow.
 * @return string
 */
function privacy_email_hash( string $email ): string {
	return is_email( $email ) ? hash_hmac( 'sha256', strtolower( $email ), encryption_key( 'privacy-email' ) ) : '';
}

/**
 * Export checkout reminder consent records for an email.
 *
 * @param string $email Email supplied by the WordPress privacy workflow.
 * @param int    $page Export page number.
 * @return array
 */
function privacy_export( string $email, int $page = 1 ): array {
	global $wpdb;
	$hash = privacy_email_hash( $email );
	if ( ! $hash ) {
		return array(
			'data' => array(),
			'done' => true,
		);
	}
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Data export is scoped to the verified email supplied by WordPress.
	$carts = $wpdb->get_results(
		$wpdb->prepare(
			'SELECT cart_id,consented_at,state FROM %i WHERE email_hash=%s ORDER BY consented_at DESC LIMIT 50 OFFSET %d',
			table( 'carts' ),
			$hash,
			max( 0, $page - 1 ) * 50
		),
		ARRAY_A
	);
	$data  = array();
	foreach ( (array) $carts as $cart ) {
		$data[] = array(
			'group_id'    => 'b4u-connect-cart',
			'group_label' => __( 'WhatsApp checkout reminder preferences', 'b4u-chat-woocommerce' ),
			'item_id'     => $cart['cart_id'],
			'data'        => array(
				array(
					'name'  => __( 'Consent recorded', 'b4u-chat-woocommerce' ),
					'value' => wp_date( DATE_ATOM, (int) $cart['consented_at'] ),
				),
				array(
					'name'  => __( 'State', 'b4u-chat-woocommerce' ),
					'value' => $cart['state'],
				),
			),
		);
	}
	return array(
		'data' => $data,
		'done' => count( $data ) < 50,
	);
}

/**
 * Remove matching checkout reminders and invalidate their recovery links.
 *
 * @param string $email Email supplied by the WordPress privacy workflow.
 * @return array
 */
function privacy_erase( string $email ): array {
	global $wpdb;
	$hash = privacy_email_hash( $email );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- The hashed email is only captured for checkout data privacy requests.
	$deleted = $hash ? $wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE email_hash=%s LIMIT 50', table( 'carts' ), $hash ) ) : 0;
	return array(
		'items_removed'  => $deleted > 0,
		'items_retained' => false === $deleted,
		'messages'       => array(),
		'done'           => $deleted < 50,
	);
}

add_filter(
	'wp_privacy_personal_data_exporters',
	static function ( array $exporters ): array {
		$exporters['b4u-connect'] = array(
			'exporter_friendly_name' => 'B4U Connect',
			'callback'               => __NAMESPACE__ . '\\privacy_export',
		);
		return $exporters;
	}
);

add_filter(
	'wp_privacy_personal_data_erasers',
	static function ( array $erasers ): array {
		$erasers['b4u-connect'] = array(
			'eraser_friendly_name' => 'B4U Connect',
			'callback'             => __NAMESPACE__ . '\\privacy_erase',
		);
		return $erasers;
	}
);
