import { z } from 'zod'

const httpsUrl = z.string().max(2048).url().transform((value, context) => {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    context.addIssue({ code: 'custom', message: 'Use an HTTPS link.' })
    return z.NEVER
  }
  return url.href
})

export const website = httpsUrl.refine(value => value.length <= 256 && !new URL(value).search)

export const presets = {
  order_placed: {
    name: 'b4u_order_placed', category: 'Utility', values: ['order'],
    body: 'We received order {{1}}. Thank you for shopping with us.',
    samples: ['1234'],
  },
  payment_due: {
    name: 'b4u_payment_due', category: 'Utility', values: ['order', 'url'],
    body: 'Order {{1}} is awaiting payment. Pay securely at {{2}}. Please reply if you need help.',
    samples: ['1234', 'https://store.example/checkout/order-pay/1234/'],
  },
  order_shipped: {
    name: 'b4u_order_shipped', category: 'Utility', values: ['order', 'url'],
    body: 'Order {{1}} is on the way. Track it at {{2}}. Thank you for shopping with us.',
    samples: ['1234', 'https://carrier.example/track/1234'],
  },
  checkout_abandoned: {
    name: 'b4u_checkout_abandoned', category: 'Marketing', values: ['url'],
    body: 'You asked us to remind you about your cart. Resume checkout at {{1}}. Reply STOP to opt out.',
    samples: ['https://store.example/checkout/?b4u_resume=example'],
  },
  payment_confirmed: {
    name: 'b4u_payment_received', category: 'Utility', values: ['order'],
    body: 'Payment for order {{1}} has been confirmed. Thank you for shopping with us.',
    samples: ['1234'],
  },
  payment_failed: {
    name: 'b4u_payment_failed', category: 'Utility', values: ['order', 'url'],
    body: 'Payment for order {{1}} could not be completed. Try again at {{2}} or contact us for help.',
    samples: ['1234', 'https://store.example/checkout/order-pay/1234/'],
  },
  order_cancelled: {
    name: 'b4u_order_cancelled', category: 'Utility', values: ['order'],
    body: 'Order {{1}} was cancelled. Reply if you have a question about the cancellation.',
    samples: ['1234'],
  },
  order_completed: {
    name: 'b4u_order_completed', category: 'Utility', values: ['order'],
    body: 'Order {{1}} is complete. Please reply if there is a problem with your order.',
    samples: ['1234'],
  },
  order_refunded: {
    name: 'b4u_order_refunded', category: 'Utility', values: ['order', 'amount'],
    body: 'A refund of {{2}} was issued for order {{1}}. Your provider may need time to post it.',
    samples: ['1234', 'USD 12.00'],
  },
  cod_confirmation_requested: {
    name: 'b4u_cod_confirmation', category: 'Utility', values: ['order', 'url'],
    body: 'Confirm cash on delivery for order {{1}} at {{2}}. Please reply if you need help.',
    samples: ['1234', 'https://store.example/?b4u_cod=example'],
  },
  invoice_requested: {
    name: 'b4u_order_invoice', category: 'Utility', values: ['order', 'url'],
    body: 'Your order details for {{1}} are available at {{2}}. Please reply if you have a question.',
    samples: ['1234', 'https://store.example/my-account/view-order/1234/'],
  },
  review_requested: {
    name: 'b4u_order_review', category: 'Marketing', values: ['order', 'url'],
    body: 'How was order {{1}}? Find your order at {{2}}. Reply STOP to opt out.',
    samples: ['1234', 'https://store.example/my-account/'],
  },
  product_back_in_stock: {
    name: 'b4u_product_back_in_stock', category: 'Marketing', values: ['order', 'url'],
    body: 'The product you asked about, {{1}}, is back in stock. See it at {{2}}. Reply STOP to opt out.',
    samples: ['Yoga mat', 'https://store.example/product/yoga-mat/'],
  },
  subscription_renewed: {
    name: 'b4u_subscription_renewed', category: 'Utility', values: ['order'],
    body: 'We received a renewal payment for order {{1}}. Reply if you need help with your subscription.',
    samples: ['1234'],
  },
  booking_confirmed: {
    name: 'b4u_booking_confirmed', category: 'Utility', values: ['order'],
    body: 'Your booking associated with order {{1}} is confirmed. Reply if you need help.',
    samples: ['1234'],
  },
  membership_payment: {
    name: 'b4u_membership_payment', category: 'Utility', values: [],
    body: 'We received your membership payment. Sign in to your account to see your current membership.',
    samples: [],
  },
  course_completed: {
    name: 'b4u_course_completed', category: 'Utility', values: [],
    body: 'A course in your account was marked complete. Sign in to review your progress.',
    samples: [],
  },
  digital_order_completed: {
    name: 'b4u_digital_order_complete', category: 'Utility', values: [],
    body: 'Your digital order is complete. Sign in to your account to access your purchase.',
    samples: [],
  },
  appointment_confirmed: {
    name: 'b4u_appointment_confirmed', category: 'Utility', values: [],
    body: 'Your appointment is confirmed. Sign in to review your booking details.',
    samples: [],
  },
  form_submitted: {
    name: 'b4u_form_received', category: 'Utility', values: [],
    body: 'We received your request. Our team will follow up here if needed.',
    samples: [],
  },
  test_message: {
    name: 'b4u_connection_test', category: 'Utility', values: [],
    body: 'This is a B4U Connect test message requested by your site administrator.',
    samples: [],
  },
} as const

export type AutomationEvent = keyof typeof presets
export const automationTypes = Object.keys(presets) as [AutomationEvent, ...AutomationEvent[]]
export const variableNames = ['order', 'url', 'amount'] as const
export const automationSetting = z.object({
  enabled: z.boolean(),
  template_id: z.uuid().optional(),
  variables: z.array(z.enum(variableNames)).max(3).optional(),
})
export const automationSettings = z.partialRecord(z.enum(automationTypes), automationSetting)

const eventBase = z.object({
  mode: z.literal('event'),
  id: z.uuid(),
  key: z.string().regex(/^[a-z0-9:-]{1,100}$/),
  order: z.string().trim().max(80).default(''),
  cart_id: z.string().regex(/^[a-f0-9]{48}$/).optional(),
  consent: z.literal(true),
  preview: z.boolean().default(false),
})

export const automationEvent = eventBase.extend({
  type: z.enum(automationTypes),
  url: httpsUrl.optional(),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  name: z.string().trim().max(100).optional(),
  amount: z.string().max(40).optional(),
  stage: z.union([z.literal(1), z.literal(2)]).optional(),
})

export const recoveredEvent = eventBase.extend({
  type: z.literal('checkout_recovered'),
  order: z.string().regex(/^[0-9]{1,20}$/),
  cart_id: z.string().regex(/^[a-f0-9]{48}$/),
  order_total: z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
})

export const storeEvent = z.union([automationEvent, recoveredEvent])

export function templateValues(
  event: z.infer<typeof automationEvent>,
  site: string,
  mapping?: readonly (typeof variableNames)[number][],
) {
  if (event.type !== 'order_shipped' && event.url && new URL(event.url).origin !== new URL(site).origin) return null
  const variables = { order: event.order, url: event.url, amount: event.amount }
  const required = presets[event.type].values
  if (!required.every(key => variables[key])) return null
  const values = (mapping ?? required).map(key => variables[key] ?? '')
  return values.every(Boolean) ? values : null
}
