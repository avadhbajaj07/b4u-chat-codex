<?php
/**
 * Opt-in alerts for out-of-stock products.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

/**
 * Render the waitlist form for unavailable simple products.
 *
 * @return void
 */
function stock_alert_form(): void {
	global $product;
	if ( ! is_connected() || ! get_option( 'b4u_connect_stock_alerts' ) || ! $product instanceof \WC_Product || ! $product->is_type( 'simple' ) || $product->is_in_stock() ) {
		return;
	}
	// The same script submits an opt-in using a different server action.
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
	?>
	<fieldset class="b4u-checkout-recovery" data-b4u-action="b4u_woo_stock" data-product="<?php echo esc_attr( $product->get_id() ); ?>">
		<legend><?php esc_html_e( 'Get a WhatsApp stock alert', 'b4u-chat-woocommerce' ); ?></legend>
		<label><?php esc_html_e( 'WhatsApp number with country code', 'b4u-chat-woocommerce' ); ?> <input type="tel" autocomplete="tel"></label>
		<label><input type="checkbox" value="1"> <?php esc_html_e( 'Notify me once when this product is back in stock. I can reply STOP to opt out.', 'b4u-chat-woocommerce' ); ?></label>
		<button type="button" class="button"><?php esc_html_e( 'Save alert preference', 'b4u-chat-woocommerce' ); ?></button>
		<span role="status"></span>
	</fieldset>
	<?php
}
add_action( 'woocommerce_single_product_summary', __NAMESPACE__ . '\\stock_alert_form', 35 );

/**
 * Store or cancel a stock alert without calling a third-party API.
 *
 * @return void
 */
function capture_stock_alert(): void {
	global $wpdb;
	check_ajax_referer( 'b4u-recovery' );
	if ( ! is_connected() || ! get_option( 'b4u_connect_stock_alerts' ) ) {
		wp_send_json_error( __( 'Stock alerts are unavailable.', 'b4u-chat-woocommerce' ), 503 );
	}
	$phone      = international_phone( sanitize_text_field( wp_unslash( $_POST['phone'] ?? '' ) ) );
	$product_id = absint( sanitize_text_field( wp_unslash( $_POST['product'] ?? '' ) ) );
	$product    = wc_get_product( $product_id );
	if ( ! $phone || ! $product || ! $product->is_type( 'simple' ) || 'publish' !== $product->get_status() ) {
		wp_send_json_error( __( 'Enter a valid WhatsApp number for this product.', 'b4u-chat-woocommerce' ), 400 );
	}
	$store_id  = connection()['id'];
	$reference = $product_id . ':' . hash_hmac( 'sha256', $phone, encryption_key( 'stock' ) );
	$event_id  = hash( 'sha256', $store_id . ':product_back_in_stock:' . $reference );
	if ( '1' !== sanitize_key( wp_unslash( $_POST['allowed'] ?? '' ) ) ) {
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Cancel only the exact scoped product and recipient.
		$wpdb->update(
			table( 'queue' ),
			array(
				'state'   => 'cancelled',
				'payload' => '',
			),
			array(
				'event_id' => $event_id,
				'state'    => 'pending',
			)
		);
		wp_send_json_success( __( 'Stock alert cancelled.', 'b4u-chat-woocommerce' ) );
	}
	if ( $product->is_in_stock() ) {
		wp_send_json_error( __( 'This product is already in stock.', 'b4u-chat-woocommerce' ), 409 );
	}
	// The stock-status action wakes the event before the watcher expires.
	if ( queue_event( 'product_back_in_stock', $reference, array( 'phone' => $phone ), 30 * DAY_IN_SECONDS, 30 * DAY_IN_SECONDS ) ) {
		wp_send_json_success( __( 'Stock alert preference saved.', 'b4u-chat-woocommerce' ) );
	}
	wp_send_json_error( __( 'Could not save your preference. Try again.', 'b4u-chat-woocommerce' ), 503 );
}
add_action( 'wp_ajax_b4u_woo_stock', __NAMESPACE__ . '\\capture_stock_alert' );
add_action( 'wp_ajax_nopriv_b4u_woo_stock', __NAMESPACE__ . '\\capture_stock_alert' );

add_action(
	'woocommerce_product_set_stock_status',
	static function ( $product_id, $status ): void {
		global $wpdb;
		if ( 'instock' !== $status || ! is_connected() || ! get_option( 'b4u_connect_stock_alerts' ) ) {
			return;
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Wake active watchers for this product without adding new recipients.
		$wpdb->query(
			$wpdb->prepare(
				'UPDATE %i SET due_at=%d WHERE connection_id=%s AND event_type=%s AND state=%s AND event_ref LIKE %s AND expires_at>%d',
				table( 'queue' ),
				time(),
				connection()['id'],
				'product_back_in_stock',
				'pending',
				$wpdb->esc_like( $product_id . ':' ) . '%',
				time()
			)
		);
	},
	10,
	2
);
