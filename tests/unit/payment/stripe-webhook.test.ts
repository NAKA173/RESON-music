import Stripe from 'stripe'
import { StripeAdapter } from '@/lib/payment/providers/stripe'
import { WebhookVerificationError } from '@/lib/payment/types'

// All signature fixtures are local and use synthetic keys. No Stripe HTTP calls.
const sdk = new Stripe('sk_test_reson_offline_fixture')
const secret = 'whsec_reson_offline_fixture'
const adapter = new StripeAdapter()
const originalSecret = process.env.STRIPE_WEBHOOK_SECRET
const originalKey = process.env.STRIPE_SECRET_KEY

function payload(type: string, object: Record<string, unknown>) {
  return JSON.stringify({ id: 'evt_fixture', object: 'event', type, data: { object }, livemode: false })
}

function signature(body: string) {
  return sdk.webhooks.generateTestHeaderString({ payload: body, secret })
}

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_reson_offline_fixture'
  process.env.STRIPE_WEBHOOK_SECRET = secret
})

afterEach(() => {
  if (originalSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET
  else process.env.STRIPE_WEBHOOK_SECRET = originalSecret
  if (originalKey === undefined) delete process.env.STRIPE_SECRET_KEY
  else process.env.STRIPE_SECRET_KEY = originalKey
})

describe('Stripe webhook verification (offline SDK fixtures)', () => {
  const body = payload('invoice.paid', { id: 'in_fixture' })

  it('normalizes a locally verified invoice event', () => {
    expect(adapter.verifyAndNormalizeWebhook(body, signature(body))).toEqual({
      kind: 'invoice_paid', providerEventId: 'evt_fixture', providerInvoiceId: 'in_fixture',
    })
  })

  it('rejects a missing signature', () => {
    expect(() => adapter.verifyAndNormalizeWebhook(body, null)).toThrow(WebhookVerificationError)
  })

  it('rejects verification when the server secret is not configured', () => {
    delete process.env.STRIPE_WEBHOOK_SECRET
    expect(() => adapter.verifyAndNormalizeWebhook(body, signature(body))).toThrow(WebhookVerificationError)
  })

  it('rejects a changed synthetic payload', () => {
    const changed = payload('invoice.paid', { id: 'in_other_fixture' })
    expect(() => adapter.verifyAndNormalizeWebhook(changed, signature(body))).toThrow(WebhookVerificationError)
  })

  it('ignores verified event types outside the payment adapter contract', () => {
    const event = payload('customer.created', { id: 'cus_fixture' })
    expect(adapter.verifyAndNormalizeWebhook(event, signature(event))).toEqual({ kind: 'ignored' })
  })
})
