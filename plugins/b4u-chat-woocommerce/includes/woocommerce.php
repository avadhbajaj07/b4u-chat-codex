<?php
/**
 * WooCommerce events and checkout consent.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

use WC_Order;

defined( 'ABSPATH' ) || exit;

const MARKETING_CONSENT = '_b4u_whatsapp_order_marketing';

add_action(
	'woocommerce_init',
	static function (): void {
		if ( ! is_connected() || ! function_exists( 'woocommerce_register_additional_checkout_field' ) ) {
			return;
		}
		foreach ( woo_consent_fields() as $id => $label ) {
			woocommerce_register_additional_checkout_field(
				array(
					'id'       => 'b4u-chat/' . $id,
					'label'    => $label,
					'location' => 'order',
					'type'     => 'checkbox',
					'required' => false,
				)
			);
		}
	}
);

/**
 * Return the separate WooCommerce consent labels.
 *
 * @return array
 */
function woo_consent_fields(): array {
	return array(
		'order-updates'   => __( 'Send me order updates on WhatsApp', 'b4u-chat-woocommerce' ),
		'order-marketing' => __( 'Send me follow-up offers and review requests on WhatsApp', 'b4u-chat-woocommerce' ),
	);
}

add_action(
	'woocommerce_after_order_notes',
	static function (): void {
		if ( is_connected() ) {
			woocommerce_form_field(
				'b4u_order_whatsapp',
				array(
					'type'  => 'checkbox',
					'label' => woo_consent_fields()['order-updates'],
				)
			);
			woocommerce_form_field(
				'b4u_order_marketing',
				array(
					'type'  => 'checkbox',
					'label' => woo_consent_fields()['order-marketing'],
				)
			);
		}
	}
);

add_action(
	'woocommerce_checkout_order_created',
	static function ( WC_Order $order ): void {
		// WooCommerce has already validated the checkout nonce before creating the order.
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified by WooCommerce checkout.
		$updates = '1' === sanitize_key( wp_unslash( $_POST['b4u_order_whatsapp'] ?? '' ) );
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified by WooCommerce checkout.
		$marketing = '1' === sanitize_key( wp_unslash( $_POST['b4u_order_marketing'] ?? '' ) );
		$order->update_meta_data( ORDER_CONSENT, $updates ? 'yes' : 'no' );
		$order->update_meta_data( MARKETING_CONSENT, $marketing ? 'yes' : 'no' );
		$order->save_meta_data();
	}
);

/**
 * Check the opt-in stored on the order by its checkout.
 *
 * @param WC_Order $order Current WooCommerce order.
 * @param bool     $marketing Whether separate marketing permission is required.
 * @return bool
 */
function order_opted_in( WC_Order $order, bool $marketing = false ): bool {
	$meta = $order->get_meta( $marketing ? MARKETING_CONSENT : ORDER_CONSENT );
	if ( '' !== $meta ) {
		return 'yes' === $meta;
	}
	$value = $order->get_meta( '_wc_other/b4u-chat/' . ( $marketing ? 'order-marketing' : 'order-updates' ) );
	return in_array( $value, array( true, 1, '1', 'yes' ), true );
}

/**
 * Normalize the billing phone using the order’s billing country.
 *
 * @param WC_Order $order Current WooCommerce order.
 * @return string
 */
function order_phone( WC_Order $order ): string {
	return international_phone( $order->get_billing_phone(), $order->get_billing_country() );
}

/**
 * Store an order reference for processing after checkout.
 *
 * @param string   $type Cloud event type.
 * @param WC_Order $order Current WooCommerce order.
 * @param int      $delay Seconds until the job can run.
 * @param string   $suffix Additional external event identifier.
 */
function queue_order( string $type, WC_Order $order, int $delay = 0, string $suffix = '' ): void {
	if ( order_opted_in( $order, 'review_requested' === $type ) ) {
		$reference = (string) $order->get_id() . ( $suffix ? ':' . $suffix : '' );
		queue_event( $type, $reference, array(), $delay );
	}
}

/**
 * Record opt-in and queue the initial order event and payment follow-up.
 *
 * @param WC_Order $order Current WooCommerce order.
 */
function order_placed( WC_Order $order ): void {
	complete_recovery_session( $order );
	if ( ! is_connected() || ! order_opted_in( $order ) ) {
		return;
	}
	$order->update_meta_data( '_b4u_whatsapp_consent_at', time() );
	$order->save_meta_data();
	queue_order( 'order_placed', $order, 30 );
	queue_order( 'payment_due', $order, 30 * MINUTE_IN_SECONDS );
	if ( 'cod' === $order->get_payment_method() ) {
		queue_order( 'cod_confirmation_requested', $order, 30 );
	}
}

add_action(
	'woocommerce_checkout_order_processed',
	static function ( $id, $posted, WC_Order $order ): void {
		order_placed( $order );
	},
	10,
	3
);
add_action( 'woocommerce_store_api_checkout_order_processed', __NAMESPACE__ . '\\order_placed' );

add_action(
	'woocommerce_payment_complete',
	static function ( $id ): void {
		$order = wc_get_order( $id );
		if ( ! $order instanceof \WC_Order ) {
			return;
		}
		queue_order( 'payment_confirmed', $order );
		queue_recovered_order( $order );
	}
);

add_action(
	'woocommerce_order_status_changed',
	static function ( $id, $previous, $status, WC_Order $order ): void {
		if ( 'failed' === $status ) {
			queue_order( 'payment_failed', $order );
		}
		if ( 'cancelled' === $status ) {
			queue_order( 'order_cancelled', $order );
		}
		if ( 'completed' === $status ) {
			queue_order( 'order_completed', $order );
			queue_order( 'review_requested', $order, 5 * DAY_IN_SECONDS );
		}
		// Some offline gateways and manual updates mark the order paid without payment_complete.
		if ( $order->get_date_paid() && 'cod' !== $order->get_payment_method() ) {
			queue_order( 'payment_confirmed', $order );
			queue_recovered_order( $order );
		}
	},
	10,
	4
);

add_action(
	'woocommerce_order_refunded',
	static function ( $id, $refund_id ): void {
		$order = wc_get_order( $id );
		if ( $order instanceof \WC_Order ) {
			queue_order( 'order_refunded', $order, 0, (string) $refund_id );
		}
	},
	10,
	2
);

add_action(
	'woocommerce_after_order_object_save',
	static function ( $order ): void {
		if ( $order instanceof \WC_Order && is_connected() && order_opted_in( $order ) && tracking_url( $order ) ) {
			queue_order( 'order_shipped', $order, 30 );
		}
	}
);

/**
 * Return an HTTPS tracking URL saved by a compatible extension.
 *
 * @param WC_Order $order Current WooCommerce order.
 * @return string
 */
function tracking_url( WC_Order $order ): string {
	foreach ( array( '_ost_tracking_items', '_wc_shipment_tracking_items' ) as $key ) {
		$shipments = $order->get_meta( $key );
		if ( ! is_array( $shipments ) ) {
			continue;
		}
		foreach ( $shipments as $shipment ) {
			$url = $shipment['custom_tracking_link'] ?? $shipment['tracking_link'] ?? '';
			if ( is_string( $url ) && str_starts_with( $url, 'https://' ) ) {
				return esc_url_raw( $url, array( 'https' ) );
			}
		}
	}
	return '';
}

/**
 * Recheck current order or cart eligibility and build the outgoing store event.
 *
 * @param array $job Claimed queue record.
 * @param array $payload Decrypted, event-specific payload.
 * @return array|null
 */
function woo_job_event( array $job, array $payload ): ?array {
	$type = $job['event_type'];
	$ref  = $job['event_ref'];
	if ( 'product_back_in_stock' === $type ) {
		$product = wc_get_product( (int) explode( ':', $ref, 2 )[0] );
		if ( ! $product || ! $product->is_in_stock() || 'publish' !== $product->get_status() || empty( $payload['phone'] ) || ! get_option( 'b4u_connect_stock_alerts' ) ) {
			return null;
		}
		return array(
			'type'    => $type,
			'consent' => true,
			'phone'   => $payload['phone'],
			'order'   => substr( wp_strip_all_tags( $product->get_name() ), 0, 80 ),
			'url'     => get_permalink( $product->get_id() ),
		);
	}
	if ( 'checkout_abandoned' === $type ) {
		return recovery_event( $ref );
	}
	$reference = explode( ':', $ref, 2 );
	$order     = wc_get_order( (int) $reference[0] );
	if ( ! $order instanceof \WC_Order ) {
		return null;
	}
	if ( 'checkout_recovered' === $type ) {
		return recovered_event( $order );
	}
	if ( ! order_opted_in( $order, 'review_requested' === $type ) || ! order_phone( $order ) || $order->has_status( array( 'checkout-draft', 'trash' ) ) ) {
		return null;
	}
	if ( $order->has_status( array( 'cancelled', 'refunded' ) ) && ! in_array( $type, array( 'order_cancelled', 'order_refunded' ), true ) ) {
		return null;
	}

	$event = array(
		'type'    => $type,
		'phone'   => order_phone( $order ),
		'consent' => true,
		'name'    => substr( sanitize_text_field( $order->get_billing_first_name() ), 0, 100 ),
		'order'   => (string) $order->get_order_number(),
	);
	switch ( $type ) {
		case 'payment_failed':
			if ( ! $order->has_status( 'failed' ) ) {
				return null;
			}
			// Fall through to the online payment guard.
		case 'payment_due':
			if ( 'cod' === $order->get_payment_method() || $order->is_paid() || ! $order->needs_payment() ) {
				return null;
			}
			$event['url'] = $order->get_checkout_payment_url();
			break;
		case 'payment_confirmed':
			if ( ! $order->get_date_paid() || 'cod' === $order->get_payment_method() ) {
				return null;
			}
			break;
		case 'order_shipped':
			$event['url'] = tracking_url( $order );
			if ( empty( $event['url'] ) ) {
				return null;
			}
			break;
		case 'cod_confirmation_requested':
			if ( 'cod' !== $order->get_payment_method() || $order->has_status( array( 'completed', 'failed' ) ) || $order->get_meta( '_b4u_cod_confirmed_at' ) ) {
				return null;
			}
			$event['url'] = cod_url( $order );
			if ( ! $event['url'] ) {
				return null;
			}
			break;
		case 'invoice_requested':
			$event['url'] = $order->needs_payment() ? $order->get_checkout_payment_url() : $order->get_view_order_url();
			if ( ! $order->get_customer_id() && ! $order->needs_payment() ) {
				return null;
			}
			break;
		case 'order_refunded':
			$refund = wc_get_order( (int) ( $reference[1] ?? 0 ) );
			if ( ! $refund instanceof \WC_Order_Refund || $refund->get_parent_id() !== $order->get_id() ) {
				return null;
			}
			$event['amount'] = $order->get_currency() . ' ' . wc_format_decimal( $refund->get_amount(), wc_get_price_decimals() );
			break;
		case 'order_cancelled':
			if ( ! $order->has_status( 'cancelled' ) ) {
				return null;
			}
			break;
		case 'order_completed':
		case 'review_requested':
			if ( ! $order->has_status( 'completed' ) ) {
				return null;
			}
			if ( 'review_requested' === $type ) {
				$event['url'] = get_permalink( wc_get_page_id( 'myaccount' ) );
			}
			break;
	}
	return $event;
}

// Pending Action Scheduler events created by v0.1.0 enter the upgraded queue.
add_action(
	'b4u_woo_order_event',
	static function ( $id, $type, $store_id ): void {
		if ( in_array( $type, array( 'order_placed', 'payment_due', 'order_shipped' ), true ) ) {
			queue_event( $type, (string) $id, array(), 0, 0, $store_id );
		}
	},
	10,
	3
);

add_filter(
	'woocommerce_order_actions',
	static function ( array $actions ): array {
		if ( is_connected() ) {
			$actions['b4u_whatsapp_invoice'] = __( 'Queue invoice link on WhatsApp', 'b4u-chat-woocommerce' );
		}
		return $actions;
	}
);
add_action(
	'woocommerce_order_action_b4u_whatsapp_invoice',
	static function ( \WC_Order $order ): void {
		queue_order( 'invoice_requested', $order );
	}
);
