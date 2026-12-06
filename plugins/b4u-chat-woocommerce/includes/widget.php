<?php
/**
 * Floating button, shortcode, block and Elementor widget.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

/**
 * Get site widget appearance and contact preferences.
 *
 * @return array
 */
function widget_options(): array {
	return wp_parse_args(
		get_option( 'b4u_connect_widget', array() ),
		array(
			'phone'    => '',
			'label'    => __( 'Chat on WhatsApp', 'b4u-chat-woocommerce' ),
			'message'  => '',
			'color'    => '#6042cf',
			'position' => 'right',
			'floating' => false,
		)
	);
}

/**
 * Render a shareable, local HTML button linking to the configured WhatsApp number.
 *
 * @param array $options Widget attribute overrides.
 * @param bool  $floating Whether the control floats.
 * @return string
 */
function whatsapp_button( array $options = array(), bool $floating = false ): string {
	$options = array_merge( widget_options(), array_filter( $options, 'is_string' ) );
	$phone   = international_phone( $options['phone'] );
	if ( ! $phone ) {
		return '';
	}
	$url = 'https://wa.me/' . substr( $phone, 1 );
	if ( $options['message'] ) {
		$url .= '?text=' . rawurlencode( $options['message'] );
	}
	$position = 'left' === $options['position'] ? 'left' : 'right';
	$color    = sanitize_hex_color( $options['color'] );
	$classes  = 'b4u-whatsapp' . ( $floating ? ' b4u-whatsapp--floating b4u-whatsapp--' . $position : '' );
	wp_enqueue_style( 'b4u-connect-widget' );
	return sprintf(
		'<a class="%s" style="--b4u-widget-color:%s" href="%s" target="_blank" rel="noopener noreferrer">%s</a>',
		esc_attr( $classes ),
		esc_attr( $color ? $color : '#6042cf' ),
		esc_url( $url ),
		esc_html( $options['label'] ? $options['label'] : __( 'Chat on WhatsApp', 'b4u-chat-woocommerce' ) )
	);
}

add_action(
	'init',
	static function (): void {
		wp_register_style( 'b4u-connect-widget', plugins_url( 'assets/widget.css', PLUGIN ), array(), VERSION );
		wp_register_script(
			'b4u-connect-block',
			plugins_url( 'blocks/whatsapp-button/editor.js', PLUGIN ),
			array( 'wp-blocks', 'wp-block-editor', 'wp-components', 'wp-element', 'wp-i18n' ),
			VERSION,
			true
		);
		wp_set_script_translations( 'b4u-connect-block', 'b4u-chat-woocommerce' );
		register_block_type(
			dirname( PLUGIN ) . '/blocks/whatsapp-button',
			array( 'render_callback' => static fn( array $attributes ): string => whatsapp_button( $attributes ) )
		);
		add_shortcode(
			'b4u_whatsapp',
			static function ( $attributes ): string {
				$attributes = is_array( $attributes ) ? $attributes : array();
				return whatsapp_button(
					array_intersect_key(
						$attributes,
						array(
							'phone'   => true,
							'label'   => true,
							'message' => true,
						)
					)
				);
			}
		);
	}
);

add_action(
	'wp_enqueue_scripts',
	static function (): void {
		$options = widget_options();
		if ( $options['floating'] && $options['phone'] ) {
			wp_enqueue_style( 'b4u-connect-widget' );
		}
	}
);

add_action(
	'wp_footer',
	static function (): void {
		if ( widget_options()['floating'] ) {
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- whatsapp_button() escapes all dynamic attributes and text.
			echo whatsapp_button( array(), true );
		}
	}
);

add_action(
	'elementor/widgets/register',
	static function ( $manager ): void {
		if ( defined( 'ELEMENTOR_VERSION' ) && version_compare( ELEMENTOR_VERSION, '3.5', '>=' ) && class_exists( '\\Elementor\\Widget_Base' ) ) {
			require_once __DIR__ . '/class-whatsapp-widget.php';
			$manager->register( new WhatsApp_Widget() );
		}
	}
);
