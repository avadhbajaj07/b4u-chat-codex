<?php
/**
 * Signed cash-on-delivery confirmation.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

use WC_Order;

defined( 'ABSPATH' ) || exit;

/**
 * Build an expiring customer link without using the billing address or order key in the URL.
 *
 * @param WC_Order $order Cash-on-delivery order.
 * @return string
 */
function cod_url( WC_Order $order ): string {
	$created = $order->get_date_created();
	$expires = $created ? $created->getTimestamp() + 2 * DAY_IN_SECONDS : time();
	if ( $expires <= time() ) {
		return '';
	}
	$value = $order->get_id() . '.' . $expires;
	return add_query_arg( 'b4u_cod', $value . '.' . cod_signature( $order, $value ), home_url( '/' ) );
}

/**
 * Bind an unguessable link to a single order and cloud connection.
 *
 * @param WC_Order $order Cash-on-delivery order.
 * @param string   $value Public order ID and expiry.
 * @return string
 */
function cod_signature( WC_Order $order, string $value ): string {
	return hash_hmac( 'sha256', $value . ':' . $order->get_order_key() . ':' . ( connection()['id'] ?? '' ), encryption_key( 'cod' ) );
}

add_action(
	'template_redirect',
	static function (): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- A signed, expiring link authorizes display; POST also requires the WordPress nonce.
		if ( ! isset( $_GET['b4u_cod'] ) ) {
			return;
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- The signature is checked before showing any order information.
		$token = sanitize_text_field( wp_unslash( $_GET['b4u_cod'] ) );
		nocache_headers();
		header( 'Referrer-Policy: no-referrer' );
		if ( ! is_connected() || ! preg_match( '/^([1-9][0-9]{0,18})\.([0-9]{10})\.([a-f0-9]{64})$/D', $token, $parts ) || (int) $parts[2] <= time() ) {
			wp_die( esc_html__( 'This confirmation link is unavailable.', 'b4u-chat-woocommerce' ), '', array( 'response' => 404 ) );
		}
		$order = wc_get_order( (int) $parts[1] );
		if ( ! $order instanceof \WC_Order || ! hash_equals( cod_signature( $order, $parts[1] . '.' . $parts[2] ), $parts[3] ) ||
			'cod' !== $order->get_payment_method() || ! order_opted_in( $order ) ||
			$order->has_status( array( 'failed', 'cancelled', 'refunded', 'completed', 'trash' ) ) ) {
			wp_die( esc_html__( 'This confirmation link is unavailable.', 'b4u-chat-woocommerce' ), '', array( 'response' => 404 ) );
		}
		$nonce_action = 'b4u_cod_' . $order->get_id();
		if ( 'POST' === sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ?? '' ) ) ) {
			check_admin_referer( $nonce_action );
			if ( ! $order->get_meta( '_b4u_cod_confirmed_at' ) ) {
				$order->update_meta_data( '_b4u_cod_confirmed_at', time() );
				$order->save_meta_data();
				$order->add_order_note( __( 'The customer confirmed cash on delivery using their WhatsApp confirmation link.', 'b4u-chat-woocommerce' ) );
			}
			wp_safe_redirect( add_query_arg( 'b4u_cod', $token, home_url( '/' ) ), 303 );
			exit;
		}
		if ( $order->get_meta( '_b4u_cod_confirmed_at' ) ) {
			wp_die( esc_html__( 'Your cash-on-delivery order is confirmed.', 'b4u-chat-woocommerce' ), '', array( 'response' => 200 ) );
		}
		$form = '<form method="post">' . wp_nonce_field( $nonce_action, '_wpnonce', false, false ) .
			'<button type="submit">' . esc_html__( 'Confirm cash on delivery', 'b4u-chat-woocommerce' ) . '</button></form>';
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- The generated nonce and the label are escaped.
		wp_die( $form, esc_html__( 'Confirm order', 'b4u-chat-woocommerce' ), array( 'response' => 200 ) );
	}
);
