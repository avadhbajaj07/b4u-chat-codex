<?php
/**
 * Workspace pairing and credentials shared with the existing v0.1 API.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

const API        = 'https://b4u.chat/api/woocommerce';
const CLOUD      = 'https://b4u.chat';
const CONNECTION = 'b4u_woo_connection';

/**
 * Read the active site connection and decrypt its credentials.
 *
 * @return array
 */
function connection(): array {
	$stored = get_option( CONNECTION, array() );
	$stored = is_array( $stored ) ? $stored : array();
	if ( ! empty( $stored['credential'] ) ) {
		$stored += decrypt_local( $stored['credential'], 'connection:' . $stored['id'] );
	}
	return $stored;
}

/**
 * Save site connection metadata without persisting plaintext credentials.
 *
 * @param array $store Site connection information.
 * @return bool
 */
function save_connection( array $store ): bool {
	$secrets = array_intersect_key(
		$store,
		array(
			'secret'      => true,
			'next_secret' => true,
		)
	);
	$sealed  = encrypt_local( $secrets, 'connection:' . $store['id'] );
	if ( ! $sealed ) {
		return false;
	}
	unset( $store['secret'], $store['next_secret'] );
	$store['credential'] = $sealed;
	update_option( CONNECTION, $store, false );
	return true;
}

/**
 * Determine whether the site has an approved, usable connection.
 *
 * @return bool
 */
function is_connected(): bool {
	$store = connection();
	return ! empty( $store['approved'] ) && ! empty( $store['id'] ) && ! empty( $store['secret'] );
}

/**
 * Call the fixed B4U Cloud endpoint without allowing redirects.
 *
 * @param array|null $data Structured request data.
 * @param string     $secret Site connection credential.
 * @param string     $id Resource identifier.
 * @return array
 */
function request( ?array $data, string $secret = '', string $id = '' ): array {
	$args = array(
		'timeout'     => 9,
		'redirection' => 0,
		'headers'     => array( 'Content-Type' => 'application/json' ),
	);
	if ( $secret ) {
		$args['headers']['Authorization'] = 'Bearer ' . $secret;
	}
	if ( null !== $data ) {
		$args['method'] = 'POST';
		$args['body']   = wp_json_encode( $data );
	}
	$response = wp_safe_remote_request( $id ? add_query_arg( 'id', $id, API ) : API, $args );
	if ( is_wp_error( $response ) ) {
		return array(
			'http'  => 0,
			'error' => 'cloud_unavailable',
		);
	}
	$body = json_decode( wp_remote_retrieve_body( $response ), true );
	return array(
		'http'        => (int) wp_remote_retrieve_response_code( $response ),
		'retry_after' => (int) wp_remote_retrieve_header( $response, 'retry-after' ),
	) + ( is_array( $body ) ? $body : array() );
}

/**
 * Read connection health and reconcile an interrupted key rotation.
 *
 * @return array
 */
function refresh_connection(): array {
	$store = connection();
	if ( empty( $store['id'] ) || empty( $store['secret'] ) ) {
		return array();
	}

	$status = request( null, $store['secret'], $store['id'] );
	if ( ! empty( $store['next_secret'] ) && 401 === $status['http'] ) {
		$new = request( null, $store['next_secret'], $store['id'] );
		if ( 'connected' === ( $new['state'] ?? '' ) ) {
			$status          = $new;
			$store['secret'] = $store['next_secret'];
			unset( $store['next_secret'] );
		}
	}
	if ( 'connected' === ( $status['state'] ?? '' ) ) {
		$store['approved'] = true;
		$store['enabled']  = ! empty( $status['enabled'] );
	} elseif ( in_array( $status['http'], array( 401, 410 ), true ) ) {
		$store['approved'] = false;
	}
	// Encrypt v0.1 plaintext credentials on the first successful local write.
	save_connection( $store );
	update_option(
		'b4u_connect_health',
		array(
			'at'      => time(),
			'http'    => $status['http'],
			'state'   => sanitize_key( $status['state'] ?? $status['error'] ?? '' ),
			'actions' => is_array( $status['actions'] ?? null ) ? $status['actions'] : array(),
		),
		false
	);
	return $status;
}

/**
 * Refresh connection health from the background runner when due.
 */
function connection_tick(): void {
	$store  = connection();
	$health = get_option( 'b4u_connect_health', array() );
	$delay  = empty( $store['approved'] ) ? MINUTE_IN_SECONDS : 15 * MINUTE_IN_SECONDS;
	if ( ! empty( $store['secret'] ) && time() - ( $health['at'] ?? 0 ) >= $delay ) {
		refresh_connection();
	}
}
add_action( QUEUE_HOOK, __NAMESPACE__ . '\\connection_tick', 5 );

/**
 * Process an administrator’s connection action.
 */
function manage_connection(): void {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'Only site administrators can manage this connection.', 'b4u-chat-woocommerce' ), '', array( 'response' => 403 ) );
	}
	check_admin_referer( 'b4u_woo_connect' );
	$action = sanitize_key( wp_unslash( $_POST['connection_action'] ?? 'connect' ) );
	$store  = connection();
	$notice = '';

	if ( 'connect' === $action ) {
		if ( ! empty( $store['id'] ) && ! empty( $store['secret'] ) ) {
			$status = refresh_connection();
			if ( 'connected' === ( $status['state'] ?? '' ) ) {
				wp_safe_redirect( admin_url( 'admin.php?page=b4u-chat' ) );
				exit;
			}
			if ( 'pending' === ( $status['state'] ?? '' ) ) {
				redirect_to_pair( $store['id'] );
			}
			if ( empty( $status['http'] ) || $status['http'] >= 500 ) {
				$notice = 'cloud_unavailable';
			}
		}
		if ( ! $notice ) {
			$secret = bin2hex( random_bytes( 32 ) );
			$pair   = request(
				array(
					'mode'        => 'connect',
					'site'        => home_url( '/' ),
					'secret_hash' => hash( 'sha256', $secret ),
				)
			);
			if ( 201 === $pair['http'] && wp_is_uuid( $pair['id'] ?? '' ) && save_connection(
				array(
					'id'     => $pair['id'],
					'secret' => $secret,
				)
			) ) {
				delete_option( 'b4u_connect_health' );
				ensure_runner();
				redirect_to_pair( $pair['id'] );
			}
			$notice = 'pairing_failed';
		}
	} elseif ( 'refresh' === $action ) {
		$status = refresh_connection();
		if ( 'connected' === ( $status['state'] ?? '' ) ) {
			retry_repaired_jobs( $store['id'] );
		}
		ensure_runner();
		$notice = 'checked';
	} elseif ( 'rotate' === $action && is_connected() ) {
		$store['next_secret'] = $store['next_secret'] ?? bin2hex( random_bytes( 32 ) );
		if ( save_connection( $store ) ) {
			$result = request(
				array(
					'mode'        => 'rotate',
					'id'          => $store['id'],
					'secret_hash' => hash( 'sha256', $store['next_secret'] ),
				),
				$store['secret']
			);
			if ( 200 === $result['http'] ) {
				$store['secret'] = $store['next_secret'];
				unset( $store['next_secret'] );
				save_connection( $store );
				$notice = 'rotated';
			} else {
				refresh_connection();
				$notice = 'rotation_pending';
			}
		}
	} elseif ( 'disconnect' === $action && ! empty( $store['secret'] ) ) {
		$result = request(
			array(
				'mode' => 'disconnect',
				'id'   => $store['id'],
			),
			$store['secret']
		);
		if ( 200 === $result['http'] ) {
			delete_option( CONNECTION );
			delete_option( 'b4u_connect_health' );
			$notice = 'disconnected';
		} else {
			$notice = 'disconnect_pending';
		}
	}
	wp_safe_redirect( add_query_arg( 'b4u_notice', $notice, admin_url( 'admin.php?page=b4u-chat' ) ) );
	exit;
}
add_action( 'admin_post_b4u_woo_connect', __NAMESPACE__ . '\\manage_connection' );

/**
 * Open the workspace approval screen for the pending site.
 *
 * @param string $id Resource identifier.
 */
function redirect_to_pair( string $id ): void {
	// The destination host is constant, no WordPress request parameter can replace it.
	// phpcs:ignore WordPress.Security.SafeRedirect.wp_redirect_wp_redirect -- Redirect to the fixed B4U Cloud service.
	wp_redirect( CLOUD . '/connect/woocommerce?pair=' . rawurlencode( $id ) );
	exit;
}

/**
 * Return the E.164 form of a valid number, or an empty string.
 *
 * @param string $phone Phone number as entered.
 * @param string $country Two-letter country for national numbers.
 * @return string
 */
function international_phone( string $phone, string $country = '' ): string {
	if ( ! class_exists( '\\libphonenumber\\PhoneNumberUtil' ) || strlen( $phone ) > 64 ) {
		return '';
	}
	$country = strtoupper( $country );
	$phone   = trim( $phone );
	if ( ! $country && str_starts_with( $phone, '00' ) ) {
		$phone = '+' . substr( $phone, 2 );
	}
	try {
		$numbers = \libphonenumber\PhoneNumberUtil::getInstance();
		$parsed  = $numbers->parse( $phone, '' === $country ? null : $country );
		if ( $parsed->hasExtension() || ! $numbers->isValidNumber( $parsed ) ) {
			return '';
		}
		return $numbers->format( $parsed, \libphonenumber\PhoneNumberFormat::E164 );
	} catch ( \libphonenumber\NumberParseException $error ) {
		return '';
	}
}
