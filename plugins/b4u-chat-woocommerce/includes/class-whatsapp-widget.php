<?php
/**
 * Elementor widget registered only on compatible Elementor installations.
 *
 * @package B4UConnect
 */

namespace B4U\WooCommerce;

defined( 'ABSPATH' ) || exit;

/** Register a B4U WhatsApp button in Elementor. */
class WhatsApp_Widget extends \Elementor\Widget_Base {
	/**
	 * Return the Elementor widget identifier.
	 *
	 * @return string
	 */
	public function get_name(): string {
		return 'b4u-whatsapp';
	}

	/**
	 * Return the translated Elementor widget name.
	 *
	 * @return string
	 */
	public function get_title(): string {
		return __( 'B4U WhatsApp Button', 'b4u-chat-woocommerce' );
	}

	/**
	 * Return the Elementor library icon.
	 *
	 * @return string
	 */
	public function get_icon(): string {
		return 'eicon-comments';
	}

	/**
	 * Return the Elementor library categories.
	 *
	 * @return array
	 */
	public function get_categories(): array {
		return array( 'general' );
	}

	/**
	 * Declare the shared button stylesheet.
	 *
	 * @return array
	 */
	public function get_style_depends(): array {
		return array( 'b4u-connect-widget' );
	}

	/**
	 * Register the widget’s editable label and message.
	 */
	protected function register_controls(): void {
		$this->start_controls_section( 'content', array( 'label' => __( 'WhatsApp', 'b4u-chat-woocommerce' ) ) );
		$this->add_control(
			'label',
			array(
				'type'  => \Elementor\Controls_Manager::TEXT,
				'label' => __( 'Button label', 'b4u-chat-woocommerce' ),
			)
		);
		$this->add_control(
			'message',
			array(
				'type'  => \Elementor\Controls_Manager::TEXTAREA,
				'label' => __( 'Prefilled message', 'b4u-chat-woocommerce' ),
			)
		);
		$this->end_controls_section();
	}

	/**
	 * Output the shared WhatsApp button.
	 */
	protected function render(): void {
		$settings = array_filter(
			array_intersect_key(
				$this->get_settings_for_display(),
				array(
					'label'   => true,
					'message' => true,
				)
			)
		);
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- The shared renderer escapes the HTML it builds.
		echo whatsapp_button( $settings );
	}
}
