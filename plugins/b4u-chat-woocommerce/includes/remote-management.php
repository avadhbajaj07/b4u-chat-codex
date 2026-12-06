<?php
/**
 * Process explicitly authorized WooCommerce operations on the local store.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

/**
 * Poll for and acknowledge at most one command.
 *
 * @return void
 */
function poll_cloud_commands(): void {
	if ( ! is_connected() || ! get_option( 'b4u_connect_remote_management' ) || ! function_exists( 'wc_get_product' ) ) {
		return;
	}
	$store = connection();
	$reply = request(
		array(
			'mode' => 'poll',
			'id'   => $store['id'],
		),
		$store['secret']
	);
	$job   = $reply['command'] ?? null;
	if ( ! is_array( $job ) || ! wp_is_uuid( $job['id'] ?? '' ) || ! wp_is_uuid( $job['lease'] ?? '' ) ) {
		return;
	}

	$receipt_key = 'b4u_command_' . $job['id'];
	$result      = get_transient( $receipt_key );
	if ( ! is_array( $result ) ) {
		try {
			$result = execute_store_command( $job );
		} catch ( \Throwable $error ) {
			$result = array(
				'ok'   => false,
				'data' => array( 'error' => 'store_operation_failed' ),
			);
		}
		set_transient( $receipt_key, $result, 2 * DAY_IN_SECONDS );
	}

	request(
		array(
			'mode'       => 'command_result',
			'id'         => $store['id'],
			'command_id' => $job['id'],
			'lease'      => $job['lease'],
			'ok'         => $result['ok'],
			'result'     => $result['data'],
		),
		$store['secret']
	);
}
add_action( QUEUE_HOOK, __NAMESPACE__ . '\\poll_cloud_commands', 20 );

/**
 * Execute one allowlisted operation with no access to secrets or customer addresses.
 *
 * @param array $job Claimed command and its permitted fields.
 * @return array
 */
function execute_store_command( array $job ): array {
	$input = is_array( $job['input'] ?? null ) ? $job['input'] : array();
	$page  = max( 1, min( 999, (int) ( $input['page'] ?? 1 ) ) );

	switch ( $job['operation'] ?? '' ) {
		case 'list_products':
			$products = wc_get_products(
				array(
					'limit'   => 10,
					'page'    => $page,
					'status'  => array( 'publish', 'draft' ),
					'orderby' => 'ID',
					'order'   => 'DESC',
				)
			);
			$data     = array();
			foreach ( $products as $product ) {
				$data[] = array(
					'id'       => $product->get_id(),
					'sku'      => $product->get_sku(),
					'name'     => wp_strip_all_tags( $product->get_name() ),
					'price'    => $product->get_regular_price(),
					'quantity' => $product->get_stock_quantity(),
					'status'   => $product->get_status(),
				);
			}
			return array(
				'ok'   => true,
				'data' => array(
					'products' => $data,
					'page'     => $page,
				),
			);
		case 'list_orders':
			$orders = wc_get_orders(
				array(
					'limit'  => 10,
					'paged'  => $page,
					'status' => array( 'pending', 'processing', 'completed', 'on-hold', 'refunded', 'cancelled', 'failed' ),
				)
			);
			$data   = array();
			foreach ( $orders as $order ) {
				$data[] = array(
					'id'       => $order->get_id(),
					'status'   => $order->get_status(),
					'total'    => $order->get_total(),
					'currency' => $order->get_currency(),
				);
			}
			return array(
				'ok'   => true,
				'data' => array(
					'orders' => $data,
					'page'   => $page,
				),
			);
		case 'create_product':
			$sku  = sanitize_text_field( $input['sku'] ?? '' );
			$name = sanitize_text_field( $input['name'] ?? '' );
			if ( ! $sku || ! $name || ! preg_match( '/^[0-9]{1,10}(?:\.[0-9]{1,4})?$/D', $input['price'] ?? '' ) ) {
				break;
			}
			$existing = wc_get_product_id_by_sku( $sku );
			if ( $existing ) {
				$product = wc_get_product( $existing );
				if ( $product && $job['id'] === $product->get_meta( '_b4u_product_command' ) ) {
					return array(
						'ok'   => true,
						'data' => array(
							'id'     => $existing,
							'status' => $product->get_status(),
						),
					);
				}
				return array(
					'ok'   => false,
					'data' => array( 'error' => 'sku_exists' ),
				);
			}
			$product = new \WC_Product_Simple();
			$product->set_sku( $sku );
			$product->set_name( $name );
			$product->set_regular_price( $input['price'] );
			$product->set_status( 'draft' );
			$product->update_meta_data( '_b4u_product_command', $job['id'] );
			return array(
				'ok'   => true,
				'data' => array(
					'id'     => $product->save(),
					'status' => 'draft',
				),
			);
		case 'set_inventory':
			$product = wc_get_product( (int) ( $input['product_id'] ?? 0 ) );
			$qty     = $input['quantity'] ?? null;
			if ( ! $product || ! $product->managing_stock() || ! $product->is_type( array( 'simple', 'variation' ) ) || ! is_int( $qty ) || $qty < 0 || $qty > 1_000_000 ) {
				break;
			}
			$current  = (int) $product->get_stock_quantity();
			$expected = $input['expected_quantity'] ?? null;
			if ( $qty !== $current && $expected !== $current ) {
				return array(
					'ok'   => false,
					'data' => array(
						'error'    => 'inventory_changed',
						'quantity' => $current,
					),
				);
			}
			if ( $current !== $qty ) {
				wc_update_product_stock( $product, $qty, 'set' );
			}
			return array(
				'ok'   => true,
				'data' => array(
					'id'       => $product->get_id(),
					'quantity' => $qty,
				),
			);
	}

	return array(
		'ok'   => false,
		'data' => array( 'error' => 'unsupported_or_invalid_operation' ),
	);
}
