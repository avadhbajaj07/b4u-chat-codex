<?php
/**
 * Plugin Name: b4u.chat for WooCommerce
 * Description: Connect WooCommerce to b4u.chat for WhatsApp order updates and checkout follow-ups.
 * Version: 0.1.0
 * Requires at least: 6.5
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 * Author: b4u.chat
 * License: MIT
 */
namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

const API = 'https://b4u.chat/api/woocommerce';
const CONNECTION = 'b4u_woo_connection';
const GROUP = 'b4u-chat';
const ORDER_CONSENT = '_b4u_whatsapp_order_updates';

require_once __DIR__ . '/checkout-recovery.php';

add_action( 'before_woocommerce_init', static function () {
	if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
	}
} );

add_action( 'admin_menu', static function () {
	add_submenu_page( 'woocommerce', 'b4u.chat', 'b4u.chat', 'manage_woocommerce', 'b4u-chat', __NAMESPACE__ . '\\settings' );
} );

function connection() {
	return get_option( CONNECTION, array() );
}

function is_connected() {
	return ! empty( connection()['approved'] );
}

function request( $data, $secret = '', $id = '' ) {
	$args = array( 'timeout' => 12, 'redirection' => 0, 'headers' => array( 'Content-Type' => 'application/json' ) );
	if ( $secret ) {
		$args['headers']['Authorization'] = 'Bearer ' . $secret;
	}
	if ( null !== $data ) {
		$args['method'] = 'POST';
		$args['body'] = wp_json_encode( $data );
	}
	$response = wp_remote_request( $id ? add_query_arg( 'id', $id, API ) : API, $args );
	if ( is_wp_error( $response ) ) {
		return array( 'http' => 0, 'error' => 'Unable to reach b4u.chat' );
	}
	$body = json_decode( wp_remote_retrieve_body( $response ), true );
	return array( 'http' => wp_remote_retrieve_response_code( $response ) ) + ( is_array( $body ) ? $body : array() );
}

add_action( 'admin_post_b4u_woo_connect', static function () {
	if ( ! current_user_can( 'manage_woocommerce' ) ) {
		wp_die( 'You cannot manage this store.' );
	}
	check_admin_referer( 'b4u_woo_connect' );
	$old = connection();
	if ( ! empty( $old['id'] ) && 'connected' === ( request( null, $old['secret'], $old['id'] )['state'] ?? '' ) ) {
		wp_safe_redirect( admin_url( 'admin.php?page=b4u-chat' ) );
		exit;
	}
	$secret = bin2hex( random_bytes( 32 ) );
	$pair = request( array( 'mode' => 'connect', 'site' => home_url( '/' ), 'secret_hash' => hash( 'sha256', $secret ) ) );
	if ( 201 !== $pair['http'] || ! preg_match( '/^[a-f0-9-]{36}$/D', $pair['id'] ?? '' ) ) {
		wp_die( 'Connection could not start. Check HTTPS and try again.', 'b4u.chat', array( 'back_link' => true ) );
	}
	update_option( CONNECTION, array( 'id' => $pair['id'], 'secret' => $secret ), false );
	wp_redirect( 'https://b4u.chat/connect/woocommerce?pair=' . rawurlencode( $pair['id'] ) );
	exit;
} );

function settings() {
	$store = connection();
	$status = empty( $store['id'] ) ? array() : request( null, $store['secret'], $store['id'] );
	$connected = 'connected' === ( $status['state'] ?? '' );
	if ( $connected && empty( $store['approved'] ) ) {
		$store['approved'] = true;
		update_option( CONNECTION, $store, false );
	} elseif ( in_array( $status['http'] ?? 0, array( 401, 410 ), true ) ) {
		unset( $store['approved'] );
		update_option( CONNECTION, $store, false );
	}
	echo '<div class="wrap"><h1>b4u.chat for WooCommerce</h1>';
	if ( $connected ) {
		echo '<p>' . ( ! empty( $status['enabled'] ) ? 'Connected · Live sending' : 'Connected · Test mode (no WhatsApp messages are sent)' ) . '</p>';
		echo '<p><a class="button button-primary" href="https://b4u.chat/connect/woocommerce">Manage store and view events</a></p>';
	} else {
		if ( 'pending' === ( $status['state'] ?? '' ) ) {
			echo '<p>Approval is pending. <a href="' . esc_url( 'https://b4u.chat/connect/woocommerce?pair=' . $store['id'] ) . '">Approve in b4u.chat</a>, then refresh this page.</p>';
		}
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="b4u_woo_connect">';
		wp_nonce_field( 'b4u_woo_connect' );
		submit_button( 'Connect b4u.chat' );
		echo '</form>';
	}
	$last = get_option( 'b4u_woo_last_event' );
	if ( $last ) {
		echo '<p>Latest event: ' . esc_html( $last ) . '</p>';
	}
	echo '</div>';
}

add_action( 'woocommerce_init', static function () {
	if ( ! is_connected() || ! function_exists( 'woocommerce_register_additional_checkout_field' ) ) {
		return;
	}
	woocommerce_register_additional_checkout_field( array(
		'id' => 'b4u-chat/order-updates',
		'label' => 'Send me order updates on WhatsApp',
		'location' => 'order',
		'type' => 'checkbox',
		'required' => false,
	) );
} );

add_action( 'woocommerce_after_order_notes', static function () {
	if ( is_connected() ) {
		woocommerce_form_field( 'b4u_order_whatsapp', array(
			'type' => 'checkbox',
			'label' => 'Send me order updates on WhatsApp',
		) );
	}
} );

add_action( 'woocommerce_checkout_order_created', static function ( $order ) {
	if ( isset( $_POST['b4u_order_whatsapp'] ) && '1' === $_POST['b4u_order_whatsapp'] ) {
		$order->update_meta_data( ORDER_CONSENT, 'yes' );
		$order->save_meta_data();
	}
} );

add_action( 'woocommerce_checkout_order_processed', static function ( $id, $posted, $order ) {
	order_placed( $order );
}, 10, 3 );

add_action( 'woocommerce_store_api_checkout_order_processed', static function ( $order ) {
	order_placed( $order );
} );

function order_placed( $order ) {
	complete_recovery_session();
	if ( ! is_connected() || ! order_opted_in( $order ) ) {
		return;
	}
	schedule( 'b4u_woo_order_event', array( $order->get_id(), 'order_placed', connection()['id'], 0 ), time() + 30 );
	schedule( 'b4u_woo_order_event', array( $order->get_id(), 'payment_due', connection()['id'], 0 ), time() + 30 * MINUTE_IN_SECONDS );
}

function order_opted_in( $order ) {
	if ( 'yes' === $order->get_meta( ORDER_CONSENT ) ) {
		return true;
	}
	$value = $order->get_meta( '_wc_other/b4u-chat/order-updates' );
	return in_array( $value, array( true, 1, '1', 'yes' ), true );
}

function schedule( $hook, $args, $when ) {
	if ( function_exists( 'as_has_scheduled_action' ) && did_action( 'action_scheduler_init' ) && ! as_has_scheduled_action( $hook, $args, GROUP ) ) {
		as_schedule_single_action( $when, $hook, $args, GROUP, true );
	}
}

function international_phone( $phone, $country = '' ) {
	$phone = preg_replace( '/[^+0-9]/', '', $phone );
	if ( 0 === strpos( $phone, '00' ) ) {
		$phone = '+' . substr( $phone, 2 );
	}
	$calling = array( 'IN' => '91', 'US' => '1', 'CA' => '1', 'GB' => '44', 'AU' => '61', 'CH' => '41', 'FR' => '33', 'DE' => '49', 'AE' => '971' );
	if ( 0 !== strpos( $phone, '+' ) && isset( $calling[ $country ] ) ) {
		$digits = ltrim( $phone, '0' );
		$code = $calling[ $country ];
		$phone = ( in_array( $country, array( 'IN', 'US', 'CA' ), true ) && strlen( $digits ) > 10 && 0 === strpos( $digits, $code ) )
			? '+' . $digits : '+' . $code . $digits;
	}
	return preg_match( '/^\+[1-9][0-9]{7,14}$/D', $phone ) ? $phone : '';
}

function deliver_event( $store_id, $key, $type, $phone, $order = '', $url = '' ) {
	$store = connection();
	if ( ( $store['id'] ?? '' ) !== $store_id || ! $phone ) {
		return;
	}
	$data = array( 'mode' => 'event', 'id' => $store['id'], 'key' => $key, 'type' => $type, 'phone' => $phone, 'consent' => true, 'order' => $order );
	if ( $url ) {
		$data['url'] = $url;
	}
	$result = request( $data, $store['secret'] );
	$label = $result['status'] ?? $result['error'] ?? 'Unrecognized response';
	update_option( 'b4u_woo_last_event', sanitize_text_field( $type . ' · ' . $label ), false );
	if ( ! $result['http'] || 429 === $result['http'] || 503 === $result['http'] ) {
		throw new \RuntimeException( 'b4u.chat temporarily unavailable (' . (int) $result['http'] . ')' );
	}
}

add_action( 'woocommerce_after_order_object_save', static function ( $order ) {
	if ( $order instanceof \WC_Order && is_connected() && order_opted_in( $order ) && tracking_url( $order ) ) {
		schedule( 'b4u_woo_order_event', array( $order->get_id(), 'order_shipped', connection()['id'], 0 ), time() + 30 );
	}
} );

function tracking_url( $order ) {
	$tracking = $order->get_meta( '_ost_tracking_items' );
	if ( is_array( $tracking ) ) {
		foreach ( $tracking as $shipment ) {
			if ( ! empty( $shipment['tracking_link'] ) && 0 === strpos( $shipment['tracking_link'], 'https://' ) ) {
				return esc_url_raw( $shipment['tracking_link'], array( 'https' ) );
			}
		}
	}
	$tracking = $order->get_meta( '_wc_shipment_tracking_items' );
	if ( is_array( $tracking ) ) {
		foreach ( $tracking as $shipment ) {
			$link = $shipment['custom_tracking_link'] ?? $shipment['tracking_link'] ?? '';
			if ( 0 === strpos( $link, 'https://' ) ) {
				return esc_url_raw( $link, array( 'https' ) );
			}
		}
	}
	return '';
}

add_action( 'b4u_woo_order_event', static function ( $id, $type, $store_id, $attempt ) {
	$order = wc_get_order( $id );
	if ( ! $order || ! order_opted_in( $order ) || $order->has_status( array( 'cancelled', 'refunded', 'checkout-draft', 'trash' ) ) ) {
		return;
	}
	$url = '';
	if ( 'payment_due' === $type ) {
		if ( 'cod' === $order->get_payment_method() || $order->is_paid() || ! $order->needs_payment() ) {
			return;
		}
		$url = $order->get_checkout_payment_url();
	} elseif ( 'order_shipped' === $type ) {
		$url = tracking_url( $order );
		if ( ! $url ) {
			return;
		}
	}
	try {
		deliver_event(
			$store_id, (string) $order->get_id(), $type,
			international_phone( $order->get_billing_phone(), $order->get_billing_country() ),
			(string) $order->get_order_number(), $url
		);
	} catch ( \RuntimeException $error ) {
		if ( $attempt >= 3 ) {
			throw $error;
		}
		schedule( 'b4u_woo_order_event', array( $id, $type, $store_id, $attempt + 1 ), time() + 60 * ( 2 ** $attempt ) );
	}
}, 10, 4 );
