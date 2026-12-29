import assert from "node:assert/strict"
import test from "node:test"
import { spawnSync } from "node:child_process"
import Stripe from "stripe"

process.env.REACT_STRIPE_SECRET_KEY = "sk_test_localverification"
process.env.STRIPE_WEBHOOK_SECRET = "whsec_localverification"
process.env.EMAIL_HOST = "smtp.example.invalid"
process.env.EMAIL_PORT = "2525"
process.env.EMAIL_USER = "test@example.invalid"
process.env.EMAIL_PASS = "test-only"

const { handleStripeWebhook, default: processPayment } = await import("../controller/payment.controller.js")
const { default: PaidRegistration } = await import("../model/paidRegistration.model.js")
const { default: Conference } = await import("../model/conference.model.js")
const { createRegistration } = await import("../controller/registration.controller.js")

const stripe = new Stripe(process.env.REACT_STRIPE_SECRET_KEY)
const conferenceId = "676bace0326a947b99e7b610"

const response = () => ({
  status(code) { this.statusCode = code; return this },
  json(body) { this.body = body; return this },
  sendStatus(code) { return this.status(code) },
})

test("only a signed, paid Checkout Session registers an attendee once", async t => {
  const registrations = new Map()
  t.mock.method(PaidRegistration, "updateOne", async ({ _id }, { $setOnInsert }, options) => {
    assert.equal(options.upsert, true)
    if (!registrations.has(_id)) registrations.set(_id, $setOnInsert)
  })

  const send = async ({ id, paymentStatus, signed = true }) => {
    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: {
        id,
        client_reference_id: conferenceId,
        metadata: { conferenceId, purpose: "conference_registration" },
        mode: "payment",
        status: "complete",
        payment_status: paymentStatus,
        amount_total: 10000,
        currency: "usd",
        livemode: false,
        customer_details: { email: "Attendee@example.com", name: "Test Attendee" },
      } },
    })
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: signed ? process.env.STRIPE_WEBHOOK_SECRET : "whsec_wrongsecret",
    })
    const res = response()
    await handleStripeWebhook({ body: Buffer.from(payload), get: () => signature }, res)
    return res.statusCode
  }

  assert.equal(await send({ id: "cs_test_unsigned", paymentStatus: "paid", signed: false }), 400)
  assert.equal(await send({ id: "cs_test_unpaid", paymentStatus: "unpaid" }), 200)
  assert.equal(registrations.size, 0)
  await Promise.all([1, 2].map(async () => {
    assert.equal(await send({ id: "cs_test_paid", paymentStatus: "paid" }), 200)
  }))
  assert.equal(registrations.size, 1)
  assert.deepEqual(registrations.get("cs_test_paid"), {
    conferenceId,
    email: "attendee@example.com",
    name: "Test Attendee",
    amount: 10000,
    liveMode: false,
  })
})

test("prevent free registration while the conference requires payment", async t => {
  t.mock.method(Conference, "find", query => {
    assert.deepEqual(query, { category: "Free", paymentEnabled: { $ne: true } })
    return { select: () => ({ lean: async () => [] }) }
  })
  const res = response()
  await createRegistration({ body: {
    conferenceId, firstName: "Test", lastName: "Attendee", age: 40, phone: "00000000",
    lecture: "3", email: "test@example.invalid", identityCard: "test-id", finCode: "test-code",
  } }, res)
  assert.equal(res.statusCode, 409)
  assert.equal(res.body.code, "REGISTRATION_CLOSED")
})

test("reject invalid conference IDs before creating a session", async () => {
  const res = response()
  await processPayment({ body: { conferenceId: "invalid" } }, res)
  assert.equal(res.statusCode, 400)
})

test("Stripe demo mode refuses a live key", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", "await import('./utils/stripeUtils.js')"], {
    encoding: "utf8",
    env: { ...process.env, STRIPE_DEMO_MODE: "true", STRIPE_DEMO_SECRET_KEY: "invalid_demo_key" },
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Stripe demo mode requires a Stripe Sandbox key/)
})

test("Stripe demo mode accepts a Sandbox key and isolates its registrations", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import assert from 'node:assert/strict'
    import { stripeDemoMode } from './utils/stripeUtils.js'
    import PaidRegistration from './model/paidRegistration.model.js'
    assert.equal(stripeDemoMode, true)
    assert.equal(PaidRegistration.collection.name, 'demo_paid_registrations')
  `], {
    encoding: "utf8",
    env: { ...process.env, STRIPE_DEMO_MODE: "true", STRIPE_DEMO_SECRET_KEY: "sk_test_localverification" },
  })
  assert.equal(result.status, 0, result.stderr)
})
