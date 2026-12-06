<?php
/**
 * Customer-controlled consent for events from membership, course and booking plugins.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

const ACCOUNT_CONSENT = '_b4u_connect_account_consent';

add_shortcode(
	'b4u_whatsapp_preferences',
	static function (): string {
		if ( ! is_user_logged_in() ) {
			return esc_html__( 'Sign in to manage your WhatsApp preferences.', 'b4u-chat-woocommerce' );
		}
		$user_id = get_current_user_id();
		$options = get_user_meta( $user_id, ACCOUNT_CONSENT, true );
		ob_start();
		?>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'b4u_connect_customer' ); ?>
			<input type="hidden" name="action" value="b4u_connect_customer">
			<label><?php esc_html_e( 'WhatsApp number including country code', 'b4u-chat-woocommerce' ); ?> <input name="phone" type="tel" value="<?php echo esc_attr( $options['phone'] ?? '' ); ?>"></label>
			<p><label><input type="checkbox" name="consent" value="1" <?php checked( ! empty( $options['phone'] ) ); ?>> <?php esc_html_e( 'Send me WhatsApp updates about my bookings, memberships, purchases and courses.', 'b4u-chat-woocommerce' ); ?></label></p>
			<button type="submit"><?php esc_html_e( 'Save WhatsApp preferences', 'b4u-chat-woocommerce' ); ?></button>
		</form>
		<?php
		return (string) ob_get_clean();
	}
);

add_action(
	'admin_post_b4u_connect_customer',
	static function (): void {
		check_admin_referer( 'b4u_connect_customer' );
		$user_id = get_current_user_id();
		if ( ! $user_id ) {
			return;
		}
		if ( '1' === sanitize_key( wp_unslash( $_POST['consent'] ?? '' ) ) ) {
			$phone = international_phone( sanitize_text_field( wp_unslash( $_POST['phone'] ?? '' ) ) );
			if ( ! $phone ) {
				wp_die( esc_html__( 'Enter a valid international WhatsApp number.', 'b4u-chat-woocommerce' ), '', array( 'back_link' => true ) );
			}
			update_user_meta(
				$user_id,
				ACCOUNT_CONSENT,
				array(
					'phone' => $phone,
					'at'    => time(),
				)
			);
		} else {
			delete_user_meta( $user_id, ACCOUNT_CONSENT );
		}
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : home_url( '/' ) );
		exit;
	}
);

/**
 * Queue a subscribed registered user's service event.
 *
 * @param string $type Cloud event type.
 * @param string $identity Provider event reference.
 * @param int    $user_id WordPress account ID.
 * @return void
 */
function queue_account_event( string $type, string $identity, int $user_id ): void {
	$opted = $user_id ? get_user_meta( $user_id, ACCOUNT_CONSENT, true ) : array();
	if ( ! empty( $opted['phone'] ) ) {
		queue_event( $type, hash( 'sha256', $identity ), array( 'user_id' => $user_id ) );
	}
}

/**
 * Check that account consent is still active before dispatch.
 *
 * @param string $type Cloud event type.
 * @param int    $user_id WordPress account ID.
 * @return array|null
 */
function account_event( string $type, int $user_id ): ?array {
	$opted = get_user_meta( $user_id, ACCOUNT_CONSENT, true );
	if ( empty( $opted['phone'] ) ) {
		return null;
	}
	$phone = international_phone( $opted['phone'] );
	return $phone ? array(
		'type'    => $type,
		'consent' => true,
		'phone'   => $phone,
	) : null;
}
