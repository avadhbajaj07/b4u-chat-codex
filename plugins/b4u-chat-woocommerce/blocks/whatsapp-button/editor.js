(function ({ blocks, blockEditor, components, element, i18n }) {
	const { createElement: h, Fragment } = element;
	const { __ }                         = i18n;
	const domain                         = 'b4u-chat-woocommerce';

	blocks.registerBlockType(
		'b4u-connect/whatsapp-button',
		{
			apiVersion: 3,
			title: __( 'B4U WhatsApp Button', domain ),
			category: 'widgets',
			icon: 'format-chat',
			attributes: {
				label: { type: 'string' },
				message: { type: 'string' },
			},
			edit( { attributes, setAttributes } ) {
				const props = blockEditor.useBlockProps();

				return h(
					Fragment,
					null,
					h(
						blockEditor.InspectorControls,
						null,
						h(
							components.PanelBody,
							{ title: __( 'WhatsApp button', domain ) },
							h(
								components.TextControl,
								{
									label: __( 'Button label', domain ),
									value: attributes.label || '',
									onChange: (label) => setAttributes( { label } ),
								}
							),
							h(
								components.TextareaControl,
								{
									label: __( 'Prefilled message', domain ),
									value: attributes.message || '',
									onChange: (message) => setAttributes( { message } ),
								}
							)
						)
					),
					h(
						'div',
						props,
						h( 'span', { className: 'b4u-whatsapp' }, attributes.label || __( 'Chat on WhatsApp', domain ) ),
						h( 'p', null, __( 'Uses the phone number in B4U Connect settings.', domain ) )
					)
				);
			},
			save: () => null,
		}
	);
})( window.wp );
