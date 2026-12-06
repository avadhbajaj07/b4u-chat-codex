<?php
/**
 * B4U Connect administration.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

add_action(
	'admin_menu',
	static function (): void {
		add_menu_page( 'B4U Connect', 'B4U Connect', 'manage_options', 'b4u-chat', __NAMESPACE__ . '\\settings', 'dashicons-format-chat' );
	}
);

add_action(
	'admin_enqueue_scripts',
	static function ( string $screen ): void {
		if ( 'toplevel_page_b4u-chat' === $screen ) {
			wp_enqueue_style( 'b4u-connect-admin', plugins_url( 'assets/admin.css', PLUGIN ), array(), VERSION );
		}
	}
);

add_action(
	'admin_init',
	static function (): void {
		wp_add_privacy_policy_content(
			'B4U Connect',
			'<p>' . esc_html__( 'B4U Connect can send a customer’s WhatsApp number, consented order reference, and tracking or recovery link to b4u.chat. When checkout recovery is requested, this site keeps an encrypted cart snapshot for up to 48 hours. Form integrations transfer only the configured phone and optional name on opted-in submissions. WhatsApp messages are delivered using Meta.', 'b4u-chat-woocommerce' ) . '</p>'
		);
	}
);

/**
 * Render a protected action form on the connection dashboard.
 *
 * @param string $label Visible control label.
 * @param string $action Action identifier.
 * @param bool   $primary Whether to use primary button styling.
 */
function admin_action( string $label, string $action, bool $primary = false ): void {
	?>
	<form method="post" class="b4u-inline" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<?php wp_nonce_field( 'b4u_woo_connect' ); ?>
		<input type="hidden" name="action" value="b4u_woo_connect">
		<input type="hidden" name="connection_action" value="<?php echo esc_attr( $action ); ?>">
		<button type="submit" class="button <?php echo $primary ? 'button-primary' : 'button-secondary'; ?>"><?php echo esc_html( $label ); ?></button>
	</form>
	<?php
}

/**
 * Open a protected settings form for the selected section.
 *
 * @param string $section Settings section.
 */
function options_form( string $section ): void {
	?>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<?php wp_nonce_field( 'b4u_connect_options' ); ?>
		<input type="hidden" name="action" value="b4u_connect_options">
		<input type="hidden" name="section" value="<?php echo esc_attr( $section ); ?>">
	<?php
}

/**
 * Render the B4U Connect administration screen.
 */
function settings(): void {
	// The query parameter switches views without changing state.
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only view selection.
	$tab    = sanitize_key( wp_unslash( $_GET['tab'] ?? 'overview' ) );
	$tabs   = array(
		'overview'     => __( 'Overview', 'b4u-chat-woocommerce' ),
		'widget'       => __( 'WhatsApp widget', 'b4u-chat-woocommerce' ),
		'automation'   => __( 'Automations', 'b4u-chat-woocommerce' ),
		'integrations' => __( 'Integrations', 'b4u-chat-woocommerce' ),
		'activity'     => __( 'Activity', 'b4u-chat-woocommerce' ),
	);
	$tab    = isset( $tabs[ $tab ] ) ? $tab : 'overview';
	$store  = connection();
	$health = get_option( 'b4u_connect_health', array() );
	?>
	<div class="wrap b4u-admin">
		<header class="b4u-header">
			<h1>B4U Connect</h1>
			<p><?php esc_html_e( 'WhatsApp and automation for your WordPress site.', 'b4u-chat-woocommerce' ); ?></p>
		</header>
		<nav aria-label="<?php esc_attr_e( 'B4U Connect settings', 'b4u-chat-woocommerce' ); ?>" class="b4u-tabs">
			<?php foreach ( $tabs as $id => $label ) : ?>
				<a href="<?php echo esc_url( admin_url( 'admin.php?page=b4u-chat&tab=' . $id ) ); ?>" <?php echo $id === $tab ? 'aria-current="page"' : ''; ?>><?php echo esc_html( $label ); ?></a>
			<?php endforeach; ?>
		</nav>
		<?php
		admin_notice();
		switch ( $tab ) {
			case 'widget':
				render_widget_settings();
				break;
			case 'automation':
				render_automations( $health );
				break;
			case 'integrations':
				render_integration_settings();
				break;
			case 'activity':
				render_activity();
				break;
			default:
				render_overview( $store, $health );
		}
		?>
	</div>
	<?php
}

/**
 * Show the result of the last administrator action.
 */
function admin_notice(): void {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Known message keys issued by the form handlers.
	$key      = sanitize_key( wp_unslash( $_GET['b4u_notice'] ?? '' ) );
	$messages = array(
		'saved'              => __( 'Settings saved.', 'b4u-chat-woocommerce' ),
		'checked'            => __( 'Connection checked. See the result below.', 'b4u-chat-woocommerce' ),
		'invalid_phone'      => __( 'Enter a valid international phone number.', 'b4u-chat-woocommerce' ),
		'rotated'            => __( 'The site credential was replaced and the previous credential was revoked.', 'b4u-chat-woocommerce' ),
		'rotation_pending'   => __( 'The rotation response was interrupted. Refresh connection status to recover it.', 'b4u-chat-woocommerce' ),
		'disconnected'       => __( 'The site credential was revoked and the site was disconnected.', 'b4u-chat-woocommerce' ),
		'disconnect_pending' => __( 'Cloud revocation could not be confirmed. Check your connection and try again.', 'b4u-chat-woocommerce' ),
		'pairing_failed'     => __( 'Connection could not start. Check that the site uses HTTPS and that B4U Cloud is reachable.', 'b4u-chat-woocommerce' ),
		'cloud_unavailable'  => __( 'B4U Cloud did not respond. Retry when your connection is available.', 'b4u-chat-woocommerce' ),
		'test_queued'        => __( 'Test queued. Check Activity for the result.', 'b4u-chat-woocommerce' ),
		'queue_failed'       => __( 'Could not queue the test. Check the connection and site diagnostics.', 'b4u-chat-woocommerce' ),
	);
	if ( isset( $messages[ $key ] ) ) {
		echo '<div class="notice notice-info inline"><p>' . esc_html( $messages[ $key ] ) . '</p></div>';
	}
}

/**
 * Render connection controls, status and diagnostics.
 *
 * @param array $store Site connection information.
 * @param array $health Cached workspace health and catalog.
 */
function render_overview( array $store, array $health ): void {
	?>
	<div class="b4u-cards">
		<section class="b4u-card">
			<h2><?php esc_html_e( 'Workspace connection', 'b4u-chat-woocommerce' ); ?></h2>
			<?php if ( is_connected() ) : ?>
				<p class="b4u-pill"><?php echo ! empty( $store['enabled'] ) ? esc_html__( 'Live sending', 'b4u-chat-woocommerce' ) : esc_html__( 'Connected in test mode', 'b4u-chat-woocommerce' ); ?></p>
				<p><a href="<?php echo esc_url( CLOUD . '/connect/woocommerce' ); ?>"><?php esc_html_e( 'Manage in B4U Cloud', 'b4u-chat-woocommerce' ); ?></a></p>
				<?php admin_action( __( 'Rotate site credential', 'b4u-chat-woocommerce' ), 'rotate' ); ?>
				<?php admin_action( __( 'Disconnect and revoke access', 'b4u-chat-woocommerce' ), 'disconnect' ); ?>
			<?php else : ?>
				<p><?php esc_html_e( 'Connect to your workspace and approve the site in B4U Cloud. New connections start in test mode.', 'b4u-chat-woocommerce' ); ?></p>
				<?php
				admin_action(
					! empty( $store['id'] ) && 'pending' === ( $health['state'] ?? '' )
						? __( 'Continue connection', 'b4u-chat-woocommerce' ) : __( 'Connect b4u.chat', 'b4u-chat-woocommerce' ),
					'connect',
					true
				);
				?>
			<?php endif; ?>
		</section>
		<section class="b4u-card">
			<h2><?php esc_html_e( 'Diagnostics', 'b4u-chat-woocommerce' ); ?></h2>
			<dl>
				<dt><?php esc_html_e( 'Cloud response', 'b4u-chat-woocommerce' ); ?></dt>
				<dd><?php echo esc_html( $health['state'] ?? __( 'Awaiting first check', 'b4u-chat-woocommerce' ) ); ?></dd>
				<dt><?php esc_html_e( 'Queue last ran', 'b4u-chat-woocommerce' ); ?></dt>
				<dd>
				<?php
				$ran = (int) get_option( 'b4u_connect_last_run' );
				echo esc_html( $ran ? wp_date( 'Y-m-d H:i', $ran ) : __( 'Awaiting first run', 'b4u-chat-woocommerce' ) );
				?>
				</dd>
				<dt><?php esc_html_e( 'Phone validation', 'b4u-chat-woocommerce' ); ?></dt>
				<dd><?php echo class_exists( '\\libphonenumber\\PhoneNumberUtil' ) ? 'libphonenumber' : esc_html__( 'Dependency unavailable', 'b4u-chat-woocommerce' ); ?></dd>
			</dl>
			<?php admin_action( __( 'Check connection', 'b4u-chat-woocommerce' ), 'refresh' ); ?>
		</section>
	</div>
	<?php
}

/**
 * Render the WhatsApp button and floating-widget preferences.
 */
function render_widget_settings(): void {
	$options = widget_options();
	?>
	<section class="b4u-card">
		<h2><?php esc_html_e( 'WhatsApp widget', 'b4u-chat-woocommerce' ); ?></h2>
		<p><?php esc_html_e( 'Add a floating button, insert the B4U WhatsApp Button block or Elementor widget, or paste the shortcode.', 'b4u-chat-woocommerce' ); ?> <code>[b4u_whatsapp]</code></p>
		<?php options_form( 'widget' ); ?>
		<div class="b4u-fields">
			<label><?php esc_html_e( 'WhatsApp number', 'b4u-chat-woocommerce' ); ?><input name="phone" type="tel" value="<?php echo esc_attr( $options['phone'] ); ?>" placeholder="+442079460056"></label>
			<label><?php esc_html_e( 'Button label', 'b4u-chat-woocommerce' ); ?><input name="label" value="<?php echo esc_attr( $options['label'] ); ?>" maxlength="60"></label>
			<label><?php esc_html_e( 'Prefilled message', 'b4u-chat-woocommerce' ); ?><textarea name="message" maxlength="300"><?php echo esc_textarea( $options['message'] ); ?></textarea></label>
			<label><?php esc_html_e( 'Color', 'b4u-chat-woocommerce' ); ?><input name="color" type="color" value="<?php echo esc_attr( $options['color'] ); ?>"></label>
			<label><?php esc_html_e( 'Position', 'b4u-chat-woocommerce' ); ?>
				<select name="position">
					<option value="left" <?php selected( $options['position'], 'left' ); ?>><?php esc_html_e( 'Bottom left', 'b4u-chat-woocommerce' ); ?></option>
					<option value="right" <?php selected( $options['position'], 'right' ); ?>><?php esc_html_e( 'Bottom right', 'b4u-chat-woocommerce' ); ?></option>
				</select>
			</label>
			<label><input name="floating" type="checkbox" value="1" <?php checked( $options['floating'] ); ?>> <?php esc_html_e( 'Show the floating button on public pages', 'b4u-chat-woocommerce' ); ?></label>
		</div>
		<?php submit_button(); ?>
		</form>
	</section>
	<?php
}

/**
 * Render approved-template selection and test controls.
 *
 * @param array $health Cached workspace health and catalog.
 */
function render_automations( array $health ): void {
	$actions = $health['actions'] ?? array();
	if ( ! is_connected() || ! is_array( $actions['presets'] ?? null ) ) {
		echo '<p>' . esc_html__( 'Connect your workspace and check the connection to load approved templates.', 'b4u-chat-woocommerce' ) . '</p>';
		return;
	}
	?>
	<section class="b4u-card">
		<h2><?php esc_html_e( 'WhatsApp automations', 'b4u-chat-woocommerce' ); ?></h2>
		<p><?php esc_html_e( 'Enable an event and choose an approved template. Enter the variable names in the order the template uses them.', 'b4u-chat-woocommerce' ); ?></p>
		<?php options_form( 'automation' ); ?>
		<table class="widefat striped">
			<thead><tr><th><?php esc_html_e( 'Event', 'b4u-chat-woocommerce' ); ?></th><th><?php esc_html_e( 'Approved template', 'b4u-chat-woocommerce' ); ?></th><th><?php esc_html_e( 'Variable order', 'b4u-chat-woocommerce' ); ?></th></tr></thead>
			<tbody>
			<?php foreach ( $actions['presets'] as $event => $preset ) : ?>
				<?php $current = $actions['settings'][ $event ] ?? array(); ?>
				<tr>
					<th><label><input name="automation[<?php echo esc_attr( $event ); ?>][enabled]" type="checkbox" value="1" <?php checked( ! empty( $current['enabled'] ) ); ?>> <?php echo esc_html( ucfirst( str_replace( '_', ' ', $event ) ) ); ?></label></th>
					<td><select aria-label="<?php echo esc_attr( $event ); ?>" name="automation[<?php echo esc_attr( $event ); ?>][template]">
						<option value=""><?php echo esc_html( $preset['name'] ); ?></option>
						<?php foreach ( $actions['templates'] ?? array() as $row ) : ?>
							<?php if ( $preset['category'] === $row['category'] ) : ?>
								<option value="<?php echo esc_attr( $row['id'] ); ?>" <?php selected( $current['template_id'] ?? '', $row['id'] ); ?>><?php echo esc_html( $row['name'] . ' · ' . $row['language'] ); ?></option>
							<?php endif; ?>
						<?php endforeach; ?>
					</select></td>
					<td><input name="automation[<?php echo esc_attr( $event ); ?>][variables]" value="<?php echo esc_attr( implode( ',', $current['variables'] ?? $preset['values'] ) ); ?>" aria-label="<?php echo esc_attr( $event . ' variables' ); ?>"></td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>
		<?php submit_button(); ?>
		</form>
	</section>
	<?php if ( function_exists( 'WC' ) ) : ?>
	<section class="b4u-card">
		<h2><?php esc_html_e( 'Store options', 'b4u-chat-woocommerce' ); ?></h2>
		<?php options_form( 'store' ); ?>
		<div class="b4u-fields">
		<label><?php esc_html_e( 'Existing WooCommerce coupon for second recovery links', 'b4u-chat-woocommerce' ); ?><input name="coupon" value="<?php echo esc_attr( get_option( 'b4u_connect_recovery_coupon', '' ) ); ?>"></label>
		<label><input type="checkbox" name="stock" value="1" <?php checked( (bool) get_option( 'b4u_connect_stock_alerts' ) ); ?>> <?php esc_html_e( 'Offer WhatsApp stock alerts for unavailable simple products', 'b4u-chat-woocommerce' ); ?></label>
		</div>
		<?php submit_button(); ?>
		</form>
		<?php options_form( 'remote' ); ?>
		<p><label><input type="checkbox" name="remote" value="1" <?php checked( (bool) get_option( 'b4u_connect_remote_management' ) ); ?>> <?php esc_html_e( 'Allow authorized B4U tools to read basic orders and products, create draft products and update stock', 'b4u-chat-woocommerce' ); ?></label></p>
		<?php submit_button( __( 'Save remote management setting', 'b4u-chat-woocommerce' ) ); ?>
		</form>
	</section>
	<?php endif; ?>
	<section class="b4u-card">
		<h2><?php esc_html_e( 'Test message', 'b4u-chat-woocommerce' ); ?></h2>
		<?php options_form( 'test' ); ?>
		<label><?php esc_html_e( 'Your test WhatsApp number', 'b4u-chat-woocommerce' ); ?> <input name="phone" type="tel" required placeholder="+442079460056"></label>
		<p><label><input type="checkbox" name="send_test" value="1"> <?php esc_html_e( 'Send a real message to this number if live sending is enabled in B4U Cloud', 'b4u-chat-woocommerce' ); ?></label></p>
		<?php submit_button( __( 'Queue test', 'b4u-chat-woocommerce' ) ); ?>
		</form>
	</section>
	<?php
}

/**
 * Render the recent private queue activity summary.
 */
function render_activity(): void {
	?>
	<section class="b4u-card">
		<h2><?php esc_html_e( 'Recent site events', 'b4u-chat-woocommerce' ); ?></h2>
		<?php if ( 'runner_schedule_failed' === get_option( 'b4u_connect_queue_issue' ) ) : ?>
			<p><?php esc_html_e( 'WordPress could not schedule the queue runner. Check your cron configuration and select Check connection.', 'b4u-chat-woocommerce' ); ?></p>
		<?php elseif ( 'queue_write_failed' === get_option( 'b4u_connect_queue_issue' ) ) : ?>
			<p><?php esc_html_e( 'WordPress reported a queue write error. Check database permissions and try a test event.', 'b4u-chat-woocommerce' ); ?></p>
		<?php endif; ?>
		<table class="widefat striped">
			<thead><tr><th><?php esc_html_e( 'Event', 'b4u-chat-woocommerce' ); ?></th><th><?php esc_html_e( 'State', 'b4u-chat-woocommerce' ); ?></th><th><?php esc_html_e( 'Attempts', 'b4u-chat-woocommerce' ); ?></th><th><?php esc_html_e( 'Result', 'b4u-chat-woocommerce' ); ?></th></tr></thead>
			<tbody>
			<?php foreach ( activity() as $row ) : ?>
				<tr><td><?php echo esc_html( $row['event_type'] ); ?></td><td><?php echo esc_html( $row['state'] ); ?></td><td><?php echo esc_html( $row['attempts'] ); ?></td><td><?php echo esc_html( $row['result'] ); ?></td></tr>
			<?php endforeach; ?>
			</tbody>
		</table>
		<p><a href="<?php echo esc_url( CLOUD . '/connect/woocommerce' ); ?>"><?php esc_html_e( 'Open cloud delivery and recovery reports', 'b4u-chat-woocommerce' ); ?></a></p>
		<?php options_form( 'alerts' ); ?>
		<label><input type="checkbox" name="alerts" value="1" <?php checked( (bool) get_option( 'b4u_connect_admin_email' ) ); ?>> <?php esc_html_e( 'Email the site administrator when an event needs attention', 'b4u-chat-woocommerce' ); ?></label>
		<?php submit_button(); ?>
		</form>
	</section>
	<?php
}

/**
 * Validate and save settings as a site administrator.
 */
function save_admin_options(): void {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'Only site administrators can change these settings.', 'b4u-chat-woocommerce' ), '', array( 'response' => 403 ) );
	}
	check_admin_referer( 'b4u_connect_options' );
	$section = sanitize_key( wp_unslash( $_POST['section'] ?? '' ) );
	$tab     = $section;
	$notice  = 'saved';
	switch ( $section ) {
		case 'widget':
			$raw   = sanitize_text_field( wp_unslash( $_POST['phone'] ?? '' ) );
			$phone = international_phone( $raw );
			if ( $raw && ! $phone ) {
				$notice = 'invalid_phone';
				break;
			}
			$color = sanitize_hex_color( wp_unslash( $_POST['color'] ?? '' ) );
			update_option(
				'b4u_connect_widget',
				array(
					'phone'    => $phone,
					'label'    => substr( sanitize_text_field( wp_unslash( $_POST['label'] ?? '' ) ), 0, 120 ),
					'message'  => substr( sanitize_textarea_field( wp_unslash( $_POST['message'] ?? '' ) ), 0, 400 ),
					'color'    => $color ? $color : '#6042cf',
					'position' => 'left' === sanitize_key( wp_unslash( $_POST['position'] ?? '' ) ) ? 'left' : 'right',
					'floating' => '1' === sanitize_key( wp_unslash( $_POST['floating'] ?? '' ) ),
				),
				false
			);
			break;
		case 'test':
			$tab    = 'automation';
			$phone  = international_phone( sanitize_text_field( wp_unslash( $_POST['phone'] ?? '' ) ) );
			$notice = $phone
				? ( queue_event(
					'test_message',
					wp_generate_uuid4(),
					array(
						'phone'   => $phone,
						'preview' => '1' !== sanitize_key( wp_unslash( $_POST['send_test'] ?? '' ) ),
					),
					0,
					HOUR_IN_SECONDS
				) ? 'test_queued' : 'queue_failed' )
				: 'invalid_phone';
			break;
		case 'remote':
			$tab     = 'automation';
			$allowed = '1' === sanitize_key( wp_unslash( $_POST['remote'] ?? '' ) );
			$store   = connection();
			$reply   = is_connected() ? request(
				array(
					'mode'    => 'remote',
					'id'      => $store['id'],
					'allowed' => $allowed,
				),
				$store['secret']
			) : array();
			if ( 200 === ( $reply['http'] ?? 0 ) || ! $allowed ) {
				update_option( 'b4u_connect_remote_management', $allowed, false );
			}
			$notice = 200 === ( $reply['http'] ?? 0 ) ? 'saved' : 'cloud_unavailable';
			break;
		case 'store':
			$tab    = 'automation';
			$coupon = sanitize_text_field( wp_unslash( $_POST['coupon'] ?? '' ) );
			update_option( 'b4u_connect_recovery_coupon', function_exists( 'wc_get_coupon_id_by_code' ) && wc_get_coupon_id_by_code( $coupon ) ? $coupon : '', false );
			update_option( 'b4u_connect_stock_alerts', '1' === sanitize_key( wp_unslash( $_POST['stock'] ?? '' ) ), false );
			break;
		case 'alerts':
			$tab = 'activity';
			update_option( 'b4u_connect_admin_email', '1' === sanitize_key( wp_unslash( $_POST['alerts'] ?? '' ) ), false );
			break;
		case 'automation':
			$notice = save_automation_settings();
			break;
		case 'integrations':
			save_form_mappings();
			break;
	}
	wp_safe_redirect(
		add_query_arg(
			array(
				'page'       => 'b4u-chat',
				'tab'        => $tab,
				'b4u_notice' => $notice,
			),
			admin_url( 'admin.php' )
		)
	);
	exit;
}
add_action( 'admin_post_b4u_connect_options', __NAMESPACE__ . '\\save_admin_options' );

/**
 * Send allowlisted event settings to the connected workspace.
 *
 * @return string
 */
function save_automation_settings(): string {
	// phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- The caller validates the nonce. Fields are allowlisted individually below.
	$input = isset( $_POST['automation'] ) && is_array( $_POST['automation'] ) ? wp_unslash( $_POST['automation'] ) : array();
	$store = connection();
	if ( ! is_connected() ) {
		return 'cloud_unavailable';
	}
	$presets  = get_option( 'b4u_connect_health', array() )['actions']['presets'] ?? array();
	$settings = array();
	foreach ( $presets as $event => $data ) {
		$value     = $input[ $event ] ?? array();
		$variables = array_map( 'sanitize_key', explode( ',', $value['variables'] ?? '' ) );
		$row       = array(
			'enabled'   => '1' === ( $value['enabled'] ?? '' ),
			'variables' => array_values( array_filter( $variables, static fn( $v ) => in_array( $v, $data['values'], true ) ) ),
		);
		if ( wp_is_uuid( $value['template'] ?? '' ) ) {
			$row['template_id'] = $value['template'];
		}
		$settings[ $event ] = $row;
	}
	$result = request(
		array(
			'mode'     => 'configure',
			'id'       => $store['id'],
			'settings' => (object) $settings,
		),
		$store['secret']
	);
	if ( 200 !== $result['http'] ) {
		return 'cloud_unavailable';
	}
	refresh_connection();
	return 'saved';
}
