import Conference from "../model/conference.model.js"
import PaidRegistration from "../model/paidRegistration.model.js"
import { isObjectIdOrHexString } from "mongoose"
import {
  createCheckoutSession,
  retrieveCheckoutSession,
  stripeDemoMode,
  verifyCheckoutEvent,
} from "../utils/stripeUtils.js"

const isConferencePayment = session => {
  const conferenceId = session.metadata?.conferenceId
  return (!stripeDemoMode || session.livemode === false) && isObjectIdOrHexString(conferenceId) &&
    session.client_reference_id === conferenceId && session.mode === "payment"
}

const registerPaidAttendee = async session => {
  if (session.status !== "complete" || session.payment_status !== "paid") return false

  const email = session.customer_details?.email?.trim().toLowerCase()
  if (!email || session.currency !== "usd" || !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0) {
    throw new Error("Paid registration is missing valid checkout details")
  }

  try {
    await PaidRegistration.updateOne(
      { _id: session.id },
      { $setOnInsert: {
        conferenceId: session.metadata.conferenceId,
        email,
        name: session.customer_details.name,
        amount: session.amount_total,
        liveMode: session.livemode,
      } },
      { upsert: true, runValidators: true },
    )
  } catch (error) {
    if (error.code !== 11000 || !await PaidRegistration.exists({ _id: session.id })) throw error
  }

  return true
}

export const handleStripeWebhook = async (req, res) => {
  if (!process.env.STRIPE_WEBHOOK_SECRET) return res.sendStatus(503)

  let event
  try {
    event = verifyCheckoutEvent(req.body, req.get("Stripe-Signature"))
  } catch {
    return res.sendStatus(400)
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object
    if (isConferencePayment(session) && session.metadata.purpose === "conference_registration") {
      try {
        await registerPaidAttendee(session)
      } catch (error) {
        console.error("Could not save paid registration:", error.message)
        return res.sendStatus(500)
      }
    }
  }

  return res.sendStatus(200)
}
export default async function processPayment(req, res) {
        try {
                const { conferenceId } = req.body

                if (!isObjectIdOrHexString(conferenceId)) {
                        return res.status(400).json({
                                error: "A valid conference ID is required",
                        })
                }

                const conference = await Conference.findById(conferenceId).lean()

                if (!conference) {
                        return res.status(404).json({
                                error: "Conference not found",
                        })
                }

                if (conference.paymentEnabled !== true) {
                        return res.status(400).json({
                                error: "Payment is not available for this conference",
                        })
                }

                if (!Number.isFinite(conference.price) || conference.price <= 0) {
                        return res.status(500).json({
                                error: "Conference price is invalid",
                        })
                }

                const session = await createCheckoutSession(conference)

return res.status(200).json({
        url: session.url,
})
        } catch (error) {
                console.error("Checkout creation failed:", error.message)

return res.status(500).json({
        error: "Unable to create checkout session",
})
        }
}

export const getPaymentStatus = async (req, res) => {
  res.set("Cache-Control", "no-store")

  const { sessionId } = req.query

  if (
    typeof sessionId !== "string" ||
    !/^cs_(test_|live_)?[A-Za-z0-9]+$/.test(sessionId) ||
    sessionId.length > 255
  ) {
    return res.status(400).json({
      error: "A valid checkout session ID is required",
    })
  }

  try {
    const session = await retrieveCheckoutSession(sessionId)
    if (!isConferencePayment(session)) {
      return res.status(400).json({
        error: "This checkout session is not a conference payment",
      })
    }

    const paid = session.status === "complete" && session.payment_status === "paid"
    const registered = paid && session.metadata.purpose === "conference_registration"
      ? await registerPaidAttendee(session)
      : false
    return res.status(200).json({ paid, registered })
  } catch (error) {
    console.error("Payment status check failed:", error.message)

    if (error.code === "resource_missing") {
      return res.status(404).json({
        error: "Checkout session not found",
      })
    }

    return res.status(500).json({
      error: "Unable to verify payment",
    })
  }
}
