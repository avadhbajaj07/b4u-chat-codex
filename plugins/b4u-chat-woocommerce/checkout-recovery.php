<?php
/**
 * Opted-in checkout reminders and recovery attribution.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

use WC_Order;

defined( 'ABSPATH' ) || exit;

const CART_SESSION = 'b4u_recovery_id';

/**
 * Render the separate checkout reminder opt-in.
 *
 * @return string
 */
function recovery_fields(): string {
	if ( ! is_connected() || is_order_received_page() || is_checkout_pay_page() ) {
		return '';
	}
	wp_enqueue_script( 'b4u-checkout-recovery', plugins_url( 'checkout-recovery.js', PLUGIN ), array(), VERSION, true );
	wp_localize_script(
		'b4u-checkout-recovery',
		'b4uCheckoutRecovery',
		array(
			'url'    => admin_url( 'admin-ajax.php' ),
			'nonce'  => wp_create_nonce( 'b4u-recovery' ),
			'saving' => __( 'Saving…', 'b4u-chat-woocommerce' ),
			'error'  => __( 'Could not save your preference. Try again.', 'b4u-chat-woocommerce' ),
		)
	);
	return '<fieldset class="b4u-checkout-recovery"><legend>' . esc_html__( 'Save this checkout on WhatsApp', 'b4u-chat-woocommerce' ) . '</legend>'
		. '<label>' . esc_html__( 'WhatsApp number including country code', 'b4u-chat-woocommerce' ) . ' <input type="tel" autocomplete="tel" placeholder="+442079460056"></label> '
		. '<label><input type="checkbox"> ' . esc_html__( 'Send me up to two WhatsApp reminders if I leave this checkout. I can reply STOP at any time.', 'b4u-chat-woocommerce' ) . '</label> '
		. '<button type="button" class="button">' . esc_html__( 'Save reminder preference', 'b4u-chat-woocommerce' ) . '</button> <span role="status"></span></fieldset>';
}

add_action(
	'woocommerce_before_checkout_form',
	static function (): void {
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- recovery_fields() escapes its translated text.
		echo recovery_fields();
	}
);
add_filter(
	'render_block_woocommerce/checkout',
	static function ( string $html ): string {
		return recovery_fields() . $html;
	}
);

/**
 * Load an unexpired encrypted checkout snapshot for the active site connection.
 *
 * @param string $id Resource identifier.
 * @return array|null
 */
function cart_snapshot( string $id ): ?array {
	global $wpdb;
	if ( ! preg_match( '/^[a-f0-9]{48}$/D', $id ) ) {
		return null;
	}
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Read the current state before sending or restoring a checkout.
	$row = $wpdb->get_row(
		$wpdb->prepare( 'SELECT * FROM %i WHERE cart_id=%s AND connection_id=%s AND expires_at>%d', table( 'carts' ), $id, connection()['id'] ?? '', time() ),
		ARRAY_A
	);
	if ( ! $row ) {
		return null;
	}
	$data = decrypt_local( $row['payload'], 'cart:' . $id );
	return $data ? array(
		'row'  => $row,
		'data' => $data,
	) : null;
}

/**
 * Invalidate a checkout snapshot and remove its private payload.
 *
 * @param string $id Resource identifier.
 * @param string $state New state.
 */
function mark_cart( string $id, string $state ): void {
	global $wpdb;
	// An order/cancellation immediately clears personal data and invalidates its links.
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Keep only the attribution key until its retention period.
	$wpdb->update(
		table( 'carts' ),
		array(
			'state'   => $state,
			'payload' => '',
		),
		array(
			'cart_id'       => $id,
			'connection_id' => connection()['id'] ?? '',
			'state'         => 'active',
		)
	);
}

/**
 * Stop checkout reminders and attribute qualifying recovered orders.
 *
 * @param WC_Order $order Current WooCommerce order.
 */
function complete_recovery_session( ?WC_Order $order = null ): void {
	$session = WC()->session;
	$id      = $session ? $session->get( CART_SESSION ) : null;
	if ( ! is_string( $id ) || ! $id ) {
		return;
	}
	if ( $order && $session->get( 'b4u_recovered_click' ) === $id ) {
		$cart = cart_snapshot( $id );
		if ( $cart && order_phone( $order ) === $cart['data']['phone'] ) {
			$order->update_meta_data( '_b4u_recovered_cart', $id );
			$order->save_meta_data();
		}
	}
	mark_cart( $id, $order ? 'ordered' : 'cancelled' );
	delete_transient( 'b4u_checkout_' . $id ); // v0.1.0 upgrade path.
	$session->__unset( CART_SESSION );
	$session->__unset( 'b4u_recovered_click' );
}

/**
 * Persist an explicit checkout reminder request and queue the eligible stages.
 */
function capture_checkout(): void {
	global $wpdb;
	check_ajax_referer( 'b4u-recovery' );
	if ( ! is_connected() ) {
		wp_send_json_error( __( 'Checkout reminders are unavailable.', 'b4u-chat-woocommerce' ), 503 );
	}
	if ( ! WC()->cart ) {
		wc_load_cart();
	}
	if ( ! WC()->session ) {
		wp_send_json_error( __( 'Could not load your checkout session.', 'b4u-chat-woocommerce' ), 503 );
	}
	if ( '1' !== sanitize_key( wp_unslash( $_POST['allowed'] ?? '' ) ) ) {
		complete_recovery_session();
		wp_send_json_success( __( 'Reminder preference removed.', 'b4u-chat-woocommerce' ) );
	}
	$phone = international_phone( sanitize_text_field( wp_unslash( $_POST['phone'] ?? '' ) ) );
	if ( ! $phone || WC()->cart->is_empty() ) {
		wp_send_json_error( __( 'Enter a valid international WhatsApp number and add an item to your cart.', 'b4u-chat-woocommerce' ), 400 );
	}

	$session = WC()->session;
	$old     = $session->get( CART_SESSION );
	$hash    = WC()->cart->get_cart_hash();
	$saved   = $old ? cart_snapshot( $old ) : null;
	if ( $saved && 'active' === $saved['row']['state'] && $saved['data']['phone'] === $phone && $saved['data']['cart_hash'] === $hash ) {
		wp_send_json_success( __( 'Reminder preference already saved.', 'b4u-chat-woocommerce' ) );
	}

	$now        = time();
	$phone_hash = hash_hmac( 'sha256', $phone, encryption_key( 'phone' ) );
	$item_count = count( WC()->cart->get_cart() );
	if ( $item_count > 75 ) {
		wp_send_json_error( __( 'This cart is too large to save for WhatsApp recovery.', 'b4u-chat-woocommerce' ), 400 );
	}
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- A per-phone rate limit applies across browser sessions.
	$recent = $wpdb->get_var(
		$wpdb->prepare( 'SELECT cart_id FROM %i WHERE phone_hash=%s AND consented_at>%d LIMIT 1', table( 'carts' ), $phone_hash, $now - HOUR_IN_SECONDS )
	);
	if ( $recent && $recent !== $old ) {
		wp_send_json_error( __( 'A recent reminder preference already exists for this number.', 'b4u-chat-woocommerce' ), 429 );
	}
	$items = array();
	foreach ( WC()->cart->get_cart() as $item ) {
		$items[] = array(
			(int) $item['product_id'],
			(int) $item['quantity'],
			(int) $item['variation_id'],
			$item['variation'],
		);
	}
	$id     = bin2hex( random_bytes( 24 ) );
	$sealed = encrypt_local(
		array(
			'phone'     => $phone,
			'items'     => $items,
			'cart_hash' => $hash,
		),
		'cart:' . $id
	);
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Persist the encrypted, consented snapshot.
	$stored = $sealed && $wpdb->insert(
		table( 'carts' ),
		array(
			'cart_id'       => $id,
			'connection_id' => connection()['id'],
			'phone_hash'    => $phone_hash,
			'email_hash'    => privacy_email_hash( WC()->customer ? WC()->customer->get_billing_email() : '' ),
			'payload'       => $sealed,
			'state'         => 'active',
			'consented_at'  => $now,
			'expires_at'    => $now + 2 * DAY_IN_SECONDS,
		)
	);
	if ( ! $stored ) {
		wp_send_json_error( __( 'Could not save your preference. Try again.', 'b4u-chat-woocommerce' ), 503 );
	}
	if ( ! queue_event( 'checkout_abandoned', $id . ':1', array(), HOUR_IN_SECONDS, 2 * DAY_IN_SECONDS ) ||
		! queue_event( 'checkout_abandoned', $id . ':2', array(), DAY_IN_SECONDS, 2 * DAY_IN_SECONDS ) ) {
		mark_cart( $id, 'cancelled' );
		wp_send_json_error( __( 'Could not schedule reminders. Try again.', 'b4u-chat-woocommerce' ), 503 );
	}
	complete_recovery_session();
	$session->set_customer_session_cookie( true );
	$session->set( CART_SESSION, $id );
	wp_send_json_success( __( 'Reminder preference saved.', 'b4u-chat-woocommerce' ) );
}
add_action( 'wp_ajax_b4u_woo_recovery', __NAMESPACE__ . '\\capture_checkout' );
add_action( 'wp_ajax_nopriv_b4u_woo_recovery', __NAMESPACE__ . '\\capture_checkout' );

/**
 * Bind a checkout recovery link to the site, stage and expiry.
 *
 * @param string $id Resource identifier.
 * @param int    $stage Reminder stage.
 * @param int    $expires Checkout expiry timestamp.
 * @return string
 */
function recovery_signature( string $id, int $stage, int $expires ): string {
	return hash_hmac( 'sha256', $id . ':' . $stage . ':' . $expires . ':' . ( connection()['id'] ?? '' ), encryption_key( 'recovery' ) );
}

/**
 * Create a reminder event only for an active consented checkout snapshot.
 *
 * @param string $reference Stable event reference.
 * @return array|null
 */
function recovery_event( string $reference ): ?array {
	$parts = explode( ':', $reference, 2 );
	$id    = $parts[0];
	$stage = (int) ( $parts[1] ?? 1 );
	$cart  = cart_snapshot( $id );
	if ( ! $cart || 'active' !== $cart['row']['state'] || ! in_array( $stage, array( 1, 2 ), true ) ) {
		// v0.1.0 carts had only one reminder and an expiring opaque link.
		$legacy = 1 === $stage && preg_match( '/^[a-f0-9]{48}$/D', $id ) ? get_transient( 'b4u_checkout_' . $id ) : false;
		if ( ! $legacy || ( connection()['id'] ?? '' ) !== $legacy['store_id'] ) {
			return null;
		}
		return array(
			'type'    => 'checkout_abandoned',
			'consent' => true,
			'phone'   => $legacy['phone'],
			'url'     => add_query_arg( 'b4u_resume', $id, wc_get_checkout_url() ),
		);
	}
	$expires = (int) $cart['row']['expires_at'];
	return array(
		'type'    => 'checkout_abandoned',
		'phone'   => $cart['data']['phone'],
		'consent' => true,
		'cart_id' => $id,
		'stage'   => $stage,
		'url'     => add_query_arg(
			'b4u_resume',
			$id . '.' . $stage . '.' . recovery_signature( $id, $stage, $expires ),
			wc_get_checkout_url()
		),
	);
}

add_action(
	'b4u_woo_checkout_reminder',
	static function ( $id ): void {
		$cart = get_transient( 'b4u_checkout_' . $id );
		if ( $cart ) {
			queue_event( 'checkout_abandoned', $id . ':1', array(), 0, DAY_IN_SECONDS, $cart['store_id'] );
		}
	}
);

add_action(
	'template_redirect',
	static function (): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- The public recovery link is authenticated by its signature.
		if ( ! is_checkout() || ! isset( $_GET['b4u_resume'] ) ) {
			return;
		}
		send_nosniff_header();
		nocache_headers();
		header( 'Referrer-Policy: no-referrer' );
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Random cart key and HMAC are the recovery credential.
		$link = sanitize_text_field( wp_unslash( $_GET['b4u_resume'] ) );
		if ( is_connected() && preg_match( '/^([a-f0-9]{48})\.([12])\.([a-f0-9]{64})$/D', $link, $parts ) ) {
			$cart = cart_snapshot( $parts[1] );
			if ( $cart && WC()->cart->is_empty() && 'active' === $cart['row']['state'] && hash_equals( recovery_signature( $parts[1], (int) $parts[2], (int) $cart['row']['expires_at'] ), $parts[3] ) && restore_items( $cart['data']['items'] ) ) {
				WC()->session->set_customer_session_cookie( true );
				WC()->session->set( CART_SESSION, $parts[1] );
				WC()->session->set( 'b4u_recovered_click', $parts[1] );
				$coupon = get_option( 'b4u_connect_recovery_coupon', '' );
				if ( '2' === $parts[2] && $coupon && wc_get_coupon_id_by_code( $coupon ) ) {
					WC()->cart->apply_coupon( $coupon );
				}
			}
		} elseif ( is_connected() && preg_match( '/^[a-f0-9]{48}$/D', $link ) ) {
			$cart = get_transient( 'b4u_checkout_' . $link );
			if ( $cart && connection()['id'] === $cart['store_id'] && WC()->cart->is_empty() && restore_items( $cart['items'] ) ) {
				WC()->session->set_customer_session_cookie( true );
				WC()->session->set( CART_SESSION, $link );
			}
		}
		wp_safe_redirect( wc_get_checkout_url() );
		exit;
	}
);

/**
 * Restore available cart items through the WooCommerce cart API.
 *
 * @param array $items WooCommerce product, quantity and variation data.
 * @return bool
 */
function restore_items( array $items ): bool {
	foreach ( $items as $item ) {
		WC()->cart->add_to_cart( ...$item );
	}
	return ! WC()->cart->is_empty();
}

/**
 * Queue attribution for a paid order that came through recovery.
 *
 * @param WC_Order $order Current WooCommerce order.
 */
function queue_recovered_order( WC_Order $order ): void {
	if ( $order->get_meta( '_b4u_recovered_cart' ) ) {
		queue_event( 'checkout_recovered', (string) $order->get_id() );
	}
}

/**
 * Build the amount and currency event for an eligible paid recovered order.
 *
 * @param WC_Order $order Current WooCommerce order.
 * @return array|null
 */
function recovered_event( WC_Order $order ): ?array {
	$cart_id = $order->get_meta( '_b4u_recovered_cart' );
	if ( ! $cart_id || ! $order->get_date_paid() || $order->has_status( array( 'cancelled', 'refunded', 'failed' ) ) || 'cod' === $order->get_payment_method() ) {
		return null;
	}
	return array(
		'type'        => 'checkout_recovered',
		'cart_id'     => $cart_id,
		'order'       => (string) $order->get_id(),
		'order_total' => wc_format_decimal( $order->get_total() ),
		'currency'    => $order->get_currency(),
		'consent'     => true,
	);
}
