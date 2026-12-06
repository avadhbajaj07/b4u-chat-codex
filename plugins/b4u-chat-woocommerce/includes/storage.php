<?php
/**
 * Persistent local queue and checkout snapshots.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

const SCHEMA_VERSION = 3;
const QUEUE_HOOK     = 'b4u_connect_flush';

/**
 * Return the name of a site-local plugin table.
 *
 * @param string $suffix Additional external event identifier.
 * @return string
 */
function table( string $suffix ): string {
	global $wpdb;
	return $wpdb->prefix . 'b4u_connect_' . $suffix;
}

/**
 * Create or upgrade the site tables and ensure the runner is registered.
 */
function install_storage(): void {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$collation = $wpdb->get_charset_collate();
	$queue     = table( 'queue' );
	$carts     = table( 'carts' );

	dbDelta(
		"CREATE TABLE $queue (
			id bigint unsigned NOT NULL AUTO_INCREMENT,
			event_id char(64) NOT NULL,
			connection_id char(36) NOT NULL,
			event_type varchar(48) NOT NULL,
			event_ref varchar(100) NOT NULL,
			payload longtext NOT NULL,
			state varchar(16) NOT NULL,
			attempts smallint unsigned NOT NULL DEFAULT 0,
			due_at bigint unsigned NOT NULL,
			expires_at bigint unsigned NOT NULL,
			lease_until bigint unsigned NOT NULL DEFAULT 0,
			lease_token char(32) NOT NULL DEFAULT '',
			result varchar(120) NOT NULL DEFAULT '',
			PRIMARY KEY  (id),
			UNIQUE KEY event_id (event_id),
			KEY ready (state,due_at),
			KEY expired (expires_at)
		) $collation;"
	);
	dbDelta(
		"CREATE TABLE $carts (
			cart_id char(48) NOT NULL,
			connection_id char(36) NOT NULL,
			phone_hash char(64) NOT NULL,
			email_hash char(64) NOT NULL DEFAULT '',
			payload longtext NOT NULL,
			state varchar(16) NOT NULL,
			consented_at bigint unsigned NOT NULL,
			expires_at bigint unsigned NOT NULL,
			PRIMARY KEY  (cart_id),
			KEY by_phone (phone_hash,consented_at),
			KEY by_email (email_hash),
			KEY expired (expires_at)
		) $collation;"
	);
	if ( storage_exists( $queue ) && storage_exists( $carts ) ) {
		update_option( 'b4u_connect_schema', SCHEMA_VERSION, false );
	}
	ensure_runner();
}

/**
 * Verify that a plugin table exists after the schema upgrade.
 *
 * @param string $name Table name.
 * @return bool
 */
function storage_exists( string $name ): bool {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Verify the plugin's custom table during schema upgrades.
	return $name === $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $name ) ) );
}

/**
 * Schedule the queue runner when it is missing.
 */
function ensure_runner(): void {
	if ( wp_next_scheduled( QUEUE_HOOK ) ) {
		return;
	}
	$result = wp_schedule_event( time() + MINUTE_IN_SECONDS, 'b4u_connect_minute', QUEUE_HOOK, array(), true );
	if ( is_wp_error( $result ) && ! wp_next_scheduled( QUEUE_HOOK ) ) {
		update_option( 'b4u_connect_queue_issue', 'runner_schedule_failed', false );
	} elseif ( 'runner_schedule_failed' === get_option( 'b4u_connect_queue_issue' ) ) {
		delete_option( 'b4u_connect_queue_issue' );
	}
}

add_filter(
	'cron_schedules', // phpcs:ignore WordPress.WP.CronInterval.CronSchedulesInterval -- A bounded indexed queue needs a five-minute cadence for customer updates.
	static function ( array $schedules ): array {
		$schedules['b4u_connect_minute'] = array(
			'interval' => 5 * MINUTE_IN_SECONDS,
			'display'  => __( 'Every five minutes (B4U Connect)', 'b4u-chat-woocommerce' ),
		);
		return $schedules;
	}
);

/**
 * Stop new background executions without deleting the queue.
 */
function pause_runner(): void {
	wp_clear_scheduled_hook( QUEUE_HOOK );
}

/**
 * Apply the schema upgrade in an administrator request.
 */
function upgrade_storage(): void {
	if ( is_admin() && current_user_can( 'manage_options' ) && SCHEMA_VERSION !== (int) get_option( 'b4u_connect_schema' ) ) {
		install_storage();
	}
}
add_action( 'admin_init', __NAMESPACE__ . '\\upgrade_storage' );

/**
 * Derive an isolated local encryption key from the WordPress salts.
 *
 * @param string $purpose Encryption context.
 * @return string
 */
function encryption_key( string $purpose ): string {
	return hash_hmac( 'sha256', $purpose, wp_salt( 'auth' ), true );
}

/**
 * Seal private local data with authenticated encryption.
 *
 * @param array  $data Structured request data.
 * @param string $purpose Encryption context.
 * @return string
 */
function encrypt_local( array $data, string $purpose ): string {
	$json = wp_json_encode( $data );
	if ( false === $json || ! function_exists( 'openssl_encrypt' ) ) {
		return '';
	}
	$nonce = random_bytes( 12 );
	$tag   = '';
	$enc   = openssl_encrypt( $json, 'aes-256-gcm', encryption_key( $purpose ), OPENSSL_RAW_DATA, $nonce, $tag, $purpose );
	// phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- Store binary AES-GCM ciphertext in a text column.
	return false === $enc ? '' : base64_encode( $nonce . $tag . $enc );
}

/**
 * Decode local data only when its authentication tag matches.
 *
 * @param string $data Structured request data.
 * @param string $purpose Encryption context.
 * @return array
 */
function decrypt_local( string $data, string $purpose ): array {
	// phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode -- Decode binary AES-GCM ciphertext.
	$packed = base64_decode( $data, true );
	if ( false === $packed || strlen( $packed ) < 29 || ! function_exists( 'openssl_decrypt' ) ) {
		return array();
	}
	$json = openssl_decrypt(
		substr( $packed, 28 ),
		'aes-256-gcm',
		encryption_key( $purpose ),
		OPENSSL_RAW_DATA,
		substr( $packed, 0, 12 ),
		substr( $packed, 12, 16 ),
		$purpose
	);
	$out  = is_string( $json ) ? json_decode( $json, true ) : null;
	return is_array( $out ) ? $out : array();
}

/**
 * Insert an event using a stable, site-scoped idempotency key.
 *
 * @param string $type Cloud event type.
 * @param string $reference Stable event reference.
 * @param array  $payload Optional private payload.
 * @param int    $delay Seconds until the job can run.
 * @param int    $lifetime Retention period in seconds.
 * @param string $store_id Original connection, for legacy events.
 * @return bool
 */
function queue_event( string $type, string $reference, array $payload = array(), int $delay = 0, int $lifetime = 0, string $store_id = '' ): bool {
	global $wpdb;
	$store = connection();
	if ( ! is_connected() || ( $store_id && $store_id !== $store['id'] ) ) {
		return false;
	}
	$key = hash( 'sha256', $store['id'] . ':' . $type . ':' . $reference );
	$enc = $payload ? encrypt_local( $payload, 'queue:' . $key ) : '';
	if ( $payload && '' === $enc ) {
		return false;
	}
	$now      = time();
	$lifetime = $lifetime ? $lifetime : 7 * DAY_IN_SECONDS;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Atomic insert for the durable queue. The event ID is unique.
	$saved = $wpdb->query(
		$wpdb->prepare(
			'INSERT INTO %i (event_id,connection_id,event_type,event_ref,payload,state,due_at,expires_at)
			VALUES (%s,%s,%s,%s,%s,%s,%d,%d) ON DUPLICATE KEY UPDATE id=id',
			table( 'queue' ),
			$key,
			$store['id'],
			$type,
			$reference,
			$enc,
			'pending',
			$now + $delay,
			$now + $lifetime
		)
	);
	if ( false === $saved ) {
		update_option( 'b4u_connect_queue_issue', 'queue_write_failed', false );
		return false;
	}
	if ( 'queue_write_failed' === get_option( 'b4u_connect_queue_issue' ) ) {
		delete_option( 'b4u_connect_queue_issue' );
	}
	ensure_runner();
	return true;
}

/**
 * Calculate the bounded delay before retrying a temporary error.
 *
 * @param int $attempt Attempt number.
 * @param int $retry_after Minimum server retry interval, in seconds.
 * @return int
 */
function retry_delay( int $attempt, int $retry_after = 0 ): int {
	return max( min( 6 * HOUR_IN_SECONDS, $retry_after ), min( 3600, ( 2 ** min( $attempt, 7 ) ) * 30 ) );
}

/**
 * Record the outcome only if this worker still owns the lease.
 *
 * @param array  $job Claimed queue record.
 * @param string $token Worker lease token.
 * @param string $state New state.
 * @param string $result Non-sensitive outcome code.
 * @param int    $delay Seconds until the job can run.
 */
function finish_job( array $job, string $token, string $state, string $result, int $delay = 0 ): void {
	global $wpdb;
	$changes = array(
		'state'       => $state,
		'result'      => substr( $result, 0, 120 ),
		'lease_until' => 0,
		'lease_token' => '',
		'due_at'      => time() + $delay,
	);
	if ( in_array( $state, array( 'done', 'cancelled' ), true ) ) {
		$changes['payload'] = '';
	}
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Release only the current worker's lease.
	$wpdb->update(
		table( 'queue' ),
		$changes,
		array(
			'id'          => $job['id'],
			'lease_token' => $token,
		)
	);
}

/**
 * Build the minimal cloud payload for an eligible queue item.
 *
 * @param array $job Claimed queue record.
 * @param array $payload Decrypted, event-specific payload.
 * @return array|null
 */
function build_job_event( array $job, array $payload ): ?array {
	if ( in_array( $job['event_type'], array( 'form_submitted', 'test_message' ), true ) ) {
		return array(
			'type'    => $job['event_type'],
			'consent' => true,
		) + $payload;
	}
	if ( in_array( $job['event_type'], array( 'membership_payment', 'course_completed', 'digital_order_completed', 'appointment_confirmed' ), true ) ) {
		return account_event( $job['event_type'], (int) ( $payload['user_id'] ?? 0 ) );
	}
	if ( function_exists( __NAMESPACE__ . '\\woo_job_event' ) ) {
		return woo_job_event( $job, $payload );
	}
	return null;
}

/**
 * Process a bounded batch of eligible events and enforce retention.
 */
function flush_queue(): void {
	global $wpdb;
	$now   = time();
	$store = connection();

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Periodic retention for encrypted data and job history.
	$wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE expires_at < %d LIMIT 1000', table( 'queue' ), $now ) );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Periodic retention for checkout snapshots.
	$wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE expires_at < %d LIMIT 1000', table( 'carts' ), $now ) );
	if ( ! is_connected() || empty( $store['secret'] ) ) {
		return;
	}

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Read due rows for the active connection, with a bounded batch.
	$jobs = $wpdb->get_results(
		$wpdb->prepare(
			'SELECT * FROM %i WHERE connection_id=%s AND state IN (%s,%s) AND due_at <= %d AND lease_until < %d AND expires_at > %d ORDER BY due_at, id LIMIT 8',
			table( 'queue' ),
			$store['id'],
			'pending',
			'retry',
			$now,
			$now,
			$now
		),
		ARRAY_A
	);

	foreach ( (array) $jobs as $job ) {
		if ( time() - $now > 20 ) {
			break;
		}
		$lease = bin2hex( random_bytes( 16 ) );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Conditional claim protects overlapping cron runs.
		$claimed = $wpdb->query(
			$wpdb->prepare(
				'UPDATE %i SET lease_until=%d, lease_token=%s, attempts=attempts+1 WHERE id=%d AND lease_until < %d AND state IN (%s,%s) AND due_at <= %d',
				table( 'queue' ),
				time() + 90,
				$lease,
				$job['id'],
				time(),
				'pending',
				'retry',
				time()
			)
		);
		if ( 1 !== $claimed ) {
			continue;
		}

		try {
			$payload = $job['payload'] ? decrypt_local( $job['payload'], 'queue:' . $job['event_id'] ) : array();
			if ( $job['payload'] && ! $payload ) {
				finish_job( $job, $lease, 'blocked', 'local_key_changed' );
				continue;
			}
			$event = build_job_event( $job, $payload );
			if ( ! $event ) {
				finish_job( $job, $lease, 'cancelled', 'no_longer_eligible' );
				continue;
			}
			$key = $job['event_ref'];
			if ( 'checkout_abandoned' === $job['event_type'] && empty( $event['cart_id'] ) ) {
				$key = explode( ':', $key, 2 )[0]; // Retain legacy checkout deduplication.
			}
			$result = request(
				$event + array(
					'mode' => 'event',
					'id'   => $store['id'],
					'key'  => $key,
				),
				$store['secret']
			);
			$code   = (int) $result['http'];
			$label  = sanitize_key( $result['status'] ?? $result['error'] ?? 'cloud_unavailable' );
			if ( $code >= 200 && $code < 300 && in_array( $label, array( 'preview', 'sent', 'recorded', 'opted_out', 'disabled' ), true ) ) {
				finish_job( $job, $lease, 'done', $label );
				continue;
			}
			if ( 'processing' === $label && $job['attempts'] < 5 ) {
				// Poll the same event ID without creating another provider request.
				finish_job( $job, $lease, 'retry', $label, retry_delay( (int) $job['attempts'] + 1 ) );
				continue;
			}
			if ( 'processing' === $label || 'unknown' === $label ) {
				// The provider may already have accepted this message. It is never blindly resent.
				finish_job( $job, $lease, 'blocked', 'confirmation_required' );
				continue;
			}
			if ( ( 0 === $code || 408 === $code || 429 === $code || $code >= 500 ) && 'failed' !== $label && $job['attempts'] < 10 ) {
				finish_job( $job, $lease, 'retry', $label, retry_delay( (int) $job['attempts'] + 1, (int) ( $result['retry_after'] ?? 0 ) ) );
				continue;
			}
			finish_job( $job, $lease, 'blocked', $label );
		} catch ( \Throwable $error ) {
			finish_job( $job, $lease, 'blocked', 'local_processing_error' );
		}
	}
	update_option( 'b4u_connect_last_run', time(), false );
	notify_admin_if_needed();
}
add_action( QUEUE_HOOK, __NAMESPACE__ . '\\flush_queue' );

/**
 * Return non-sensitive state for the WordPress activity screen.
 *
 * @param int $limit Maximum number of rows.
 * @return array
 */
function activity( int $limit = 20 ): array {
	global $wpdb;
	$store = connection();
	if ( empty( $store['id'] ) || SCHEMA_VERSION !== (int) get_option( 'b4u_connect_schema' ) ) {
		return array();
	}
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Activity exposes only non-sensitive queue metadata.
	return (array) $wpdb->get_results(
		$wpdb->prepare(
			'SELECT event_type,state,attempts,result,due_at FROM %i WHERE connection_id=%s ORDER BY id DESC LIMIT %d',
			table( 'queue' ),
			$store['id'],
			$limit
		),
		ARRAY_A
	);
}

/**
 * Send a daily alert for actionable blocked events when enabled.
 */
function notify_admin_if_needed(): void {
	global $wpdb;
	if ( ! get_option( 'b4u_connect_admin_email' ) || get_transient( 'b4u_connect_alert_sent' ) ) {
		return;
	}
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Watch the active connection's actionable failures.
	$blocked = $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM %i WHERE connection_id=%s AND state=%s LIMIT 1', table( 'queue' ), connection()['id'], 'blocked' ) );
	if ( $blocked ) {
		set_transient( 'b4u_connect_alert_sent', true, DAY_IN_SECONDS );
		wp_mail(
			get_option( 'admin_email' ),
			__( 'B4U Connect needs attention', 'b4u-chat-woocommerce' ),
			__( 'One or more site events need your attention. Open the B4U Connect dashboard to view details.', 'b4u-chat-woocommerce' ) . "\n" . admin_url( 'admin.php?page=b4u-chat' )
		);
	}
}

/**
 * Retry jobs that were rejected before a message could be sent.
 *
 * @param string $connection_id Site connection identifier.
 * @return void
 */
function retry_repaired_jobs( string $connection_id ): void {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Unblock known pre-dispatch failures after an administrator verifies the connection.
	$wpdb->query(
		$wpdb->prepare(
			'UPDATE %i SET state=%s,due_at=%d,attempts=0 WHERE connection_id=%s AND state=%s AND result IN (%s,%s,%s) AND expires_at>%d',
			table( 'queue' ),
			'pending',
			time(),
			$connection_id,
			'blocked',
			'approved_template_or_whatsapp_required',
			'incompatible_template',
			'connection_required',
			time()
		)
	);
}
