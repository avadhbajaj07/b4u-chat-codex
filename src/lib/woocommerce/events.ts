import { z } from 'zod'

const httpsUrl = z.string().max(2048).url().transform((value, context) => {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    context.addIssue({ code: 'custom', message: 'The store must use HTTPS.' })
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
} as const

export const storeEvent = z.object({
  mode: z.literal('event'),
  id: z.uuid(),
  key: z.string().regex(/^[a-z0-9:-]{1,100}$/),
  type: z.enum(['order_placed', 'payment_due', 'order_shipped', 'checkout_abandoned']),
  order: z.string().trim().max(80).default(''),
  url: httpsUrl.optional(),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  consent: z.literal(true),
  preview: z.boolean().default(false),
})

export function templateValues(event: z.infer<typeof storeEvent>, site: string) {
  if (event.type !== 'order_shipped' && event.url && new URL(event.url).origin !== new URL(site).origin) {
    return null
  }
  const variables = { order: event.order, url: event.url }
  const values = presets[event.type].values.map(key => variables[key] ?? '')
  return values.every(Boolean) ? values : null
}
