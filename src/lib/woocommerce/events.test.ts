import { describe, expect, it } from 'vitest'
import { automationEvent, storeEvent, templateValues, website } from './events'

const id = '6d2fa226-4e13-4ea0-ae13-241f5dbd2900'
const site = 'https://store.example/'
const base = { mode: 'event', id, key: '123', phone: '+12025550142', consent: true }

describe('WooCommerce store events', () => {
  it('requires consent and an international phone number', () => {
    expect(storeEvent.safeParse({ ...base, type: 'order_placed', consent: false }).success).toBe(false)
    expect(storeEvent.safeParse({ ...base, type: 'order_placed', phone: '2025550142' }).success).toBe(false)
  })

  it('preserves the checkout and payment link parameters and enforces the store origin', () => {
    const url = site + 'checkout/order-pay/123/?pay_for_order=true&key=wc_order_test'
    const event = automationEvent.parse({ ...base, type: 'payment_due', order: '123', url })
    expect(templateValues(event, site)).toEqual(['123', url])
    expect(templateValues(event, 'https://another.example/')).toBeNull()
    expect(templateValues({ ...event, url: undefined }, site)).toBeNull()
    expect(storeEvent.safeParse({ ...base, type: 'payment_due', url: 'https://user:pass@store.example/' }).success).toBe(false)
  })

  it('supports a carrier URL for shipping and requires HTTPS for store pairing', () => {
    const event = automationEvent.parse({
      ...base, type: 'order_shipped', order: '123', url: 'https://carrier.example/track?q=1',
    })
    expect(templateValues(event, site)).toEqual(['123', 'https://carrier.example/track?q=1'])
    expect(website.safeParse('http://store.example').success).toBe(false)
    expect(website.safeParse('https://store.example/?token=1').success).toBe(false)
  })
})
