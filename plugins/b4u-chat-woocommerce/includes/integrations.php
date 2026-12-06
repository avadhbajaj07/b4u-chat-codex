<?php
/**
 * Optional WordPress integrations.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

/**
 * Describe each detected provider and its supported connection type.
 *
 * @return array
 */
function integration_catalog(): array {
	return array(
		'woocommerce'   => array( 'WooCommerce', array( 'woocommerce/woocommerce.php' ), MIN_WC, 'checkout' ),
		'elementor'     => array( 'Elementor', array( 'elementor/elementor.php' ), '3.5', 'widget' ),
		'elementorpro'  => array( 'Elementor Pro Forms', array( 'elementor-pro/elementor-pro.php' ), '3.15', 'forms' ),
		'cf7'           => array( 'Contact Form 7', array( 'contact-form-7/wp-contact-form-7.php' ), '5.8', 'forms' ),
		'wpforms'       => array( 'WPForms', array( 'wpforms-lite/wpforms.php', 'wpforms/wpforms.php' ), '1.8', 'forms' ),
		'gravity'       => array( 'Gravity Forms', array( 'gravityforms/gravityforms.php' ), '2.7', 'forms' ),
		'fluent'        => array( 'Fluent Forms', array( 'fluentform/fluentform.php' ), '6.2', 'forms' ),
		'formidable'    => array( 'Formidable Forms', array( 'formidable/formidable.php' ), '6.0', 'forms' ),
		'ninja'         => array( 'Ninja Forms', array( 'ninja-forms/ninja-forms.php' ), '3.6', 'forms' ),
		'bookings'      => array( 'WooCommerce Bookings', array( 'woocommerce-bookings/woocommerce-bookings.php' ), '1.15', 'addon' ),
		'subscriptions' => array( 'WooCommerce Subscriptions', array( 'woocommerce-subscriptions/woocommerce-subscriptions.php' ), '4.0', 'addon' ),
		'amelia'        => array( 'Amelia', array( 'ameliabooking/ameliabooking.php', 'ameliabooking-lite/ameliabooking.php' ), '8.0', 'addon' ),
		'bookly'        => array( 'Bookly', array( 'bookly-responsive-appointment-booking-tool/main.php' ), '', 'detect' ),
		'memberpress'   => array( 'MemberPress', array( 'memberpress/memberpress.php' ), '1.11', 'addon' ),
		'learndash'     => array( 'LearnDash', array( 'sfwd-lms/sfwd_lms.php' ), '4.0', 'addon' ),
		'tutorlms'      => array( 'Tutor LMS', array( 'tutor/tutor.php' ), '2.7', 'addon' ),
		'edd'           => array( 'Easy Digital Downloads', array( 'easy-digital-downloads/easy-digital-downloads.php' ), '3.2', 'addon' ),
	);
}

/**
 * Read the version of an active candidate plugin.
 *
 * @param array $definition Provider catalog entry.
 * @return string
 */
function active_integration( array $definition ): string {
	$active = get_option( 'active_plugins', array() );
	if ( is_multisite() ) {
		$active = array_merge( $active, array_keys( get_site_option( 'active_sitewide_plugins', array() ) ) );
	}
	foreach ( $definition[1] as $file ) {
		if ( in_array( $file, $active, true ) && is_readable( WP_PLUGIN_DIR . '/' . $file ) ) {
			return (string) get_file_data( WP_PLUGIN_DIR . '/' . $file, array( 'version' => 'Version' ) )['version'];
		}
	}
	return '';
}

/**
 * Read the form field mappings approved by the site administrator.
 *
 * @return array
 */
function form_mappings(): array {
	$stored = get_option( 'b4u_connect_form_mappings', array() );
	return is_array( $stored ) ? $stored : array();
}

/**
 * Queue only the mapped, explicitly consented fields from a valid submission.
 *
 * @param string $provider Provider identifier.
 * @param string $form Form ID or configured name.
 * @param string $entry Provider entry identifier.
 * @param array  $fields Provider fields keyed by field ID.
 */
function capture_form( string $provider, string $form, string $entry, array $fields ): void {
	$mapping = form_mappings()[ $provider ][ $form ] ?? null;
	if ( ! $mapping || ! is_connected() ) {
		return;
	}
	$consent = $fields[ $mapping['consent'] ] ?? '';
	if ( is_array( $consent ) ) {
		$consent = count( $consent ) === 1 ? reset( $consent ) : '';
	}
	if ( ! is_scalar( $consent ) || (string) $consent !== $mapping['affirmed'] ) {
		return;
	}
	$raw   = $fields[ $mapping['phone'] ] ?? '';
	$phone = is_scalar( $raw ) ? international_phone( (string) $raw, $mapping['country'] ) : '';
	if ( ! $phone ) {
		return;
	}
	$name = $fields[ $mapping['name'] ] ?? '';
	$data = array( 'phone' => $phone );
	if ( is_scalar( $name ) && $name ) {
		$data['name'] = substr( sanitize_text_field( (string) $name ), 0, 100 );
	}
	if ( ! $entry || '0' === $entry ) {
		// Lite providers may not persist entries. Limit identical retries using
		// the consented phone and form for a short window without storing a full submission.
		$entry = hash_hmac( 'sha256', $phone . ':' . (string) floor( time() / 900 ), encryption_key( 'form' ) );
	}
	queue_event( 'form_submitted', hash( 'sha256', $provider . ':' . $form . ':' . $entry ), $data, 0, 2 * DAY_IN_SECONDS );
}

/**
 * Register configured adapters after checking the installed plugin version.
 */
function enable_adapters(): void {
	$mappings = form_mappings();
	$addons   = get_option( 'b4u_connect_addons', array() );
	if ( ! is_connected() || ( ! $mappings && ! $addons ) ) {
		return;
	}
	foreach ( integration_catalog() as $id => $definition ) {
		if ( empty( $mappings[ $id ] ) && empty( $addons[ $id ] ) ) {
			continue;
		}
		$version = active_integration( $definition );
		if ( $version && $definition[2] && version_compare( $version, $definition[2], '>=' ) ) {
			register_adapter( $id );
		}
	}
}
add_action( 'plugins_loaded', __NAMESPACE__ . '\\enable_adapters', 30 );

/**
 * Register a provider’s documented post-submission or lifecycle hooks.
 *
 * @param string $id Resource identifier.
 */
function register_adapter( string $id ): void {
	switch ( $id ) {
		case 'elementorpro':
			add_action(
				'elementor_pro/forms/new_record',
				static function ( $record ): void {
					$fields = array_map( static fn( $field ) => $field['value'] ?? null, (array) $record->get( 'fields' ) );
					capture_form( 'elementorpro', (string) $record->get_form_settings( 'form_name' ), '', $fields );
				}
			);
			break;
		case 'cf7':
			add_action(
				'wpcf7_mail_sent',
				static function ( $form ): void {
					$submission = \WPCF7_Submission::get_instance();
					if ( $submission ) {
						capture_form( 'cf7', (string) $form->id(), '', (array) $submission->get_posted_data() );
					}
				}
			);
			break;
		case 'wpforms':
			add_action(
				'wpforms_process_complete',
				static function ( $fields, $entry, $form, $entry_id ): void {
					capture_form( 'wpforms', (string) $form['id'], (string) $entry_id, array_column( $fields, 'value', 'id' ) );
				},
				10,
				4
			);
			break;
		case 'gravity':
			add_action(
				'gform_after_submission',
				static function ( $entry, $form ): void {
					if ( 'spam' !== ( $entry['status'] ?? '' ) ) {
						capture_form( 'gravity', (string) $form['id'], (string) $entry['id'], $entry );
					}
				},
				10,
				2
			);
			break;
		case 'fluent':
			add_action(
				'fluentform/submission_inserted',
				static function ( $entry_id, $fields, $form ): void {
					capture_form( 'fluent', (string) $form->id, (string) $entry_id, $fields );
				},
				10,
				3
			);
			break;
		case 'formidable':
			add_action(
				'frm_after_create_entry',
				static function ( $entry_id, $form_id ): void {
					$entry = \FrmEntry::getOne( $entry_id, true );
					if ( $entry && empty( $entry->is_draft ) ) {
						capture_form( 'formidable', (string) $form_id, (string) $entry_id, (array) $entry->metas );
					}
				},
				10,
				2
			);
			break;
		case 'ninja':
			add_action(
				'ninja_forms_after_submission',
				static function ( $form ): void {
					if ( empty( $form['errors'] ) ) {
						$fields = array_column( (array) ( $form['fields'] ?? array() ), 'value', 'key' );
						capture_form( 'ninja', (string) ( $form['form_id'] ?? '' ), '', $fields );
					}
				}
			);
			break;
		case 'amelia':
			add_action(
				'amelia_after_appointment_booking_saved',
				static function ( array $booking ): void {
					$id       = $booking['id'] ?? 0;
					$customer = $booking['customer'] ?? array();
					$user_id  = absint( $customer['externalId'] ?? 0 );
					$user     = $user_id ? get_user_by( 'id', $user_id ) : false;
					if ( $id && $user && 'approved' === ( $booking['status'] ?? '' ) && 0 === strcasecmp( $user->user_email, $customer['email'] ?? '' ) ) {
						queue_account_event( 'appointment_confirmed', 'amelia:' . $id, $user_id );
					}
				}
			);
			break;
		case 'memberpress':
			add_action(
				'mepr-event-transaction-completed',
				static function ( $event ): void {
					$transaction = $event->get_data();
					if ( ! empty( $transaction->id ) && ! empty( $transaction->user_id ) ) {
						queue_account_event( 'membership_payment', 'memberpress:' . $transaction->id, (int) $transaction->user_id );
					}
				}
			);
			break;
		case 'learndash':
			add_action(
				'learndash_course_completed',
				static function ( array $event ): void {
					if ( ! empty( $event['user']->ID ) && ! empty( $event['course']->ID ) ) {
						queue_account_event( 'course_completed', 'learndash:' . $event['course']->ID . ':' . $event['user']->ID, (int) $event['user']->ID );
					}
				}
			);
			break;
		case 'tutorlms':
			add_action(
				'tutor_course_complete_after',
				static function ( $course_id ): void {
					$user_id = get_current_user_id();
					if ( $course_id && $user_id && ! current_user_can( 'manage_options' ) ) {
						queue_account_event( 'course_completed', 'tutor:' . $course_id . ':' . $user_id, $user_id );
					}
				}
			);
			break;
		case 'edd':
			add_action(
				'edd_after_order_actions',
				static function ( $id, $order, $customer ): void {
					if ( 'complete' === ( $order->status ?? '' ) && ! empty( $customer->user_id ) ) {
						queue_account_event( 'digital_order_completed', 'edd:' . $id, (int) $customer->user_id );
					}
				},
				10,
				3
			);
			break;
		case 'bookings':
			add_action(
				'woocommerce_booking_confirmed',
				static function ( $id, $booking ): void {
					if ( is_object( $booking ) && method_exists( $booking, 'get_order_id' ) ) {
						$order = wc_get_order( $booking->get_order_id() );
						if ( $order instanceof \WC_Order ) {
							queue_order( 'booking_confirmed', $order, 0, (string) $id );
						}
					}
				},
				10,
				2
			);
			break;
		case 'subscriptions':
			add_action(
				'woocommerce_subscription_renewal_payment_complete',
				static function ( $subscription, $last_order ): void {
					if ( $last_order instanceof \WC_Order ) {
						queue_order( 'subscription_renewed', $last_order );
					}
				},
				10,
				2
			);
			break;
	}
}

/**
 * List providers and show controls for configured adapters.
 */
function render_integration_settings(): void {
	?>
	<section class="b4u-card">
		<h2><?php esc_html_e( 'Installed integrations', 'b4u-chat-woocommerce' ); ?></h2>
		<?php options_form( 'integrations' ); ?>
		<table class="widefat striped">
			<thead><tr><th><?php esc_html_e( 'Plugin', 'b4u-chat-woocommerce' ); ?></th><th><?php esc_html_e( 'Status', 'b4u-chat-woocommerce' ); ?></th><th><?php esc_html_e( 'Configuration', 'b4u-chat-woocommerce' ); ?></th></tr></thead>
			<tbody>
			<?php foreach ( integration_catalog() as $id => $definition ) : ?>
				<?php
				$version    = active_integration( $definition );
				$compatible = $version && $definition[2] && version_compare( $version, $definition[2], '>=' );
				$state      = ! $version ? __( 'Not active', 'b4u-chat-woocommerce' )
					: ( 'detect' === $definition[3] ? __( 'Detected · no active adapter', 'b4u-chat-woocommerce' )
					: ( $compatible ? __( 'Compatible version detected', 'b4u-chat-woocommerce' ) : __( 'Unsupported version', 'b4u-chat-woocommerce' ) ) );
				?>
				<tr>
					<th><?php echo esc_html( $definition[0] ); ?></th>
					<td><?php echo esc_html( $state . ( $version ? ' · ' . $version : '' ) ); ?></td>
					<td>
						<?php if ( $compatible && 'forms' === $definition[3] ) : ?>
							<?php
							$forms = form_mappings()[ $id ] ?? array();
							$rows  = array();
							foreach ( $forms as $form => $mapping ) {
								$rows[] = implode( '|', array( $form, $mapping['phone'], $mapping['consent'], $mapping['affirmed'], $mapping['country'], $mapping['name'] ) );
							}
							?>
							<label>
								<?php esc_html_e( 'One form mapping per line', 'b4u-chat-woocommerce' ); ?>
								<textarea rows="2" name="mappings[<?php echo esc_attr( $id ); ?>]" placeholder="form ID|phone field|consent field|checked value|country|name field"><?php echo esc_textarea( implode( "\n", $rows ) ); ?></textarea>
							</label>
						<?php elseif ( $compatible && 'addon' === $definition[3] ) : ?>
							<label><input name="addons[<?php echo esc_attr( $id ); ?>]" type="checkbox" value="1" <?php checked( ! empty( get_option( 'b4u_connect_addons', array() )[ $id ] ) ); ?>> <?php esc_html_e( 'Enable after a staging test', 'b4u-chat-woocommerce' ); ?></label>
						<?php endif; ?>
					</td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>
		<p><?php esc_html_e( 'Use the form field IDs, and map a separate WhatsApp opt-in checkbox. For Elementor, use the form name. Set a two-letter country for local numbers or leave it empty for international numbers.', 'b4u-chat-woocommerce' ); ?></p>
		<p><?php esc_html_e( 'For account-based integrations, put the preferences shortcode on a page your customers can sign in to and use.', 'b4u-chat-woocommerce' ); ?> <code>[b4u_whatsapp_preferences]</code></p>
		<?php submit_button(); ?>
		</form>
	</section>
	<?php
}

/**
 * Validate and save per-provider mappings and add-on switches.
 */
function save_form_mappings(): void {
	// phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- The caller validates the nonce. Each mapping is sanitized below.
	$input  = isset( $_POST['mappings'] ) && is_array( $_POST['mappings'] ) ? wp_unslash( $_POST['mappings'] ) : array();
	$forms  = form_mappings();
	$addons = array();
	foreach ( integration_catalog() as $id => $definition ) {
		if ( 'forms' === $definition[3] && isset( $input[ $id ] ) && is_string( $input[ $id ] ) ) {
			$forms[ $id ] = array();
			foreach ( array_slice( (array) preg_split( '/\R/u', $input[ $id ] ), 0, 40 ) as $line ) {
				$fields = array_pad( array_map( 'sanitize_text_field', explode( '|', $line, 6 ) ), 6, '' );
				if ( $fields[0] && $fields[1] && $fields[2] && $fields[3] && $fields[1] !== $fields[2] ) {
					$forms[ $id ][ $fields[0] ] = array(
						'phone'    => $fields[1],
						'consent'  => $fields[2],
						'affirmed' => $fields[3],
						'country'  => strtoupper( $fields[4] ),
						'name'     => $fields[5],
					);
				}
			}
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified by the caller.
		if ( 'addon' === $definition[3] && '1' === sanitize_key( wp_unslash( $_POST['addons'][ $id ] ?? '' ) ) ) {
			$addons[ $id ] = true;
		}
	}
	update_option( 'b4u_connect_form_mappings', $forms, false );
	update_option( 'b4u_connect_addons', $addons, false );
}
