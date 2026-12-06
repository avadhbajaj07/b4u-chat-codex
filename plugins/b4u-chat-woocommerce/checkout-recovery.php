<?php
namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

function recovery_fields() {
	if ( ! is_connected() || is_order_received_page() || is_checkout_pay_page() ) {
		return '';
	}
	wp_enqueue_script( 'b4u-checkout-recovery', plugins_url( 'checkout-recovery.js', __FILE__ ), array(), '0.1.0', true );
	wp_localize_script( 'b4u-checkout-recovery', 'b4uCheckoutRecovery', array(
		'url' => admin_url( 'admin-ajax.php' ),
		'nonce' => wp_create_nonce( 'b4u-recovery' ),
	) );
	return '<fieldset class="b4u-checkout-recovery" style="margin-block:1em"><legend>Save this checkout on WhatsApp</legend>'
		. '<label>WhatsApp number including country code <input type="tel" autocomplete="tel" placeholder="+919876543210"></label> '
		. '<label><input type="checkbox"> Send me one WhatsApp reminder if I leave this checkout.</label> '
		. '<button type="button" class="button">Save reminder preference</button> <span role="status"></span></fieldset>';
}

add_action( 'woocommerce_before_checkout_form', static function () {
	echo recovery_fields(); // The generated markup is static and does not contain customer input.
} );
add_filter( 'render_block_woocommerce/checkout', static function ( $html ) {
	return recovery_fields() . $html;
} );

function complete_recovery_session() {
	$session = WC()->session;
	$id = $session ? $session->get( 'b4u_recovery_id' ) : null;
	if ( $id ) {
		delete_transient( 'b4u_checkout_' . $id );
		$session->__unset( 'b4u_recovery_id' );
	}
}

function capture_checkout() {
	check_ajax_referer( 'b4u-recovery' );
	if ( ! function_exists( 'WC' ) || ! is_connected() ) {
		wp_send_json_error( 'Checkout reminders are unavailable.', 503 );
	}
	if ( ! WC()->cart ) {
		wc_load_cart();
	}
	if ( ! WC()->session ) {
		wp_send_json_error( 'Could not load your checkout session.', 503 );
	}
	if ( empty( $_POST['allowed'] ) ) {
		complete_recovery_session();
		wp_send_json_success( 'Reminder preference removed.' );
	}
	$phone = international_phone( sanitize_text_field( wp_unslash( $_POST['phone'] ?? '' ) ) );
	if ( ! $phone || WC()->cart->is_empty() ) {
		wp_send_json_error( 'Enter a valid international WhatsApp number and add an item to your cart.', 400 );
	}
	WC()->session->set_customer_session_cookie( true );
	$old = WC()->session->get( 'b4u_recovery_id' );
	if ( $old ) {
		$data = get_transient( 'b4u_checkout_' . $old );
		if ( $data && time() < $data['saved_at'] + HOUR_IN_SECONDS && $data['cart_hash'] === WC()->cart->get_cart_hash() && $data['phone'] === $phone ) {
			wp_send_json_success( 'Reminder preference saved.' );
		}
		complete_recovery_session();
	}
	$phone_key = 'b4u_recovery_phone_' . hash_hmac( 'sha256', $phone, wp_salt( 'nonce' ) );
	if ( get_transient( $phone_key ) ) {
		wp_send_json_error( 'A recent reminder preference already exists for this number.', 429 );
	}
	$id = bin2hex( random_bytes( 24 ) );
	$items = array();
	foreach ( WC()->cart->get_cart() as $item ) {
		$items[] = array(
			(int) $item['product_id'],
			(int) $item['quantity'],
			(int) $item['variation_id'],
			$item['variation'],
		);
	}
	set_transient( 'b4u_checkout_' . $id, array(
		'phone' => $phone, 'store_id' => connection()['id'], 'items' => $items, 'saved_at' => time(), 'cart_hash' => WC()->cart->get_cart_hash(),
	), 2 * DAY_IN_SECONDS );
	WC()->session->set( 'b4u_recovery_id', $id );
	set_transient( $phone_key, true, HOUR_IN_SECONDS );
	schedule( 'b4u_woo_checkout_reminder', array( $id, 0 ), time() + HOUR_IN_SECONDS );
	wp_send_json_success( 'Reminder preference saved.' );
}
add_action( 'wp_ajax_b4u_woo_recovery', __NAMESPACE__ . '\\capture_checkout' );
add_action( 'wp_ajax_nopriv_b4u_woo_recovery', __NAMESPACE__ . '\\capture_checkout' );

add_action( 'b4u_woo_checkout_reminder', static function ( $id, $attempt ) {
	$cart = get_transient( 'b4u_checkout_' . $id );
	if ( ! $cart ) {
		return;
	}
	try {
		deliver_event( $cart['store_id'], $id, 'checkout_abandoned', $cart['phone'], '', add_query_arg( 'b4u_resume', $id, wc_get_checkout_url() ) );
	} catch ( \RuntimeException $error ) {
		if ( $attempt >= 3 ) {
			throw $error;
		}
		schedule( 'b4u_woo_checkout_reminder', array( $id, $attempt + 1 ), time() + 60 * ( 2 ** $attempt ) );
	}
}, 10, 2 );

add_action( 'template_redirect', static function () {
	if ( ! is_checkout() || ! isset( $_GET['b4u_resume'] ) ) {
		return;
	}
	$id = sanitize_text_field( wp_unslash( $_GET['b4u_resume'] ) );
	$cart = preg_match( '/^[a-f0-9]{48}$/D', $id ) ? get_transient( 'b4u_checkout_' . $id ) : false;
	if ( ! is_connected() || ( $cart['store_id'] ?? '' ) !== ( connection()['id'] ?? '' ) ) {
		$cart = false;
	}
	if ( $cart && WC()->cart->is_empty() ) {
		foreach ( $cart['items'] as $item ) {
			WC()->cart->add_to_cart( ...$item );
		}
	}
	if ( $cart ) {
		WC()->session->set( 'b4u_recovery_id', $id );
	}
	nocache_headers();
	wp_safe_redirect( wc_get_checkout_url() );
	exit;
} );
