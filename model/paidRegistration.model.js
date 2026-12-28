import mongoose from "mongoose"

const paidRegistrationSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // Stripe Checkout Session ID
  conferenceId: { type: mongoose.Schema.Types.ObjectId, ref: "Conference", required: true, index: true },
  email: { type: String, required: true },
  name: String,
  amount: { type: Number, required: true }, // USD cents
  liveMode: { type: Boolean, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } })

const collection = process.env.STRIPE_DEMO_MODE === "true" ? "demo_paid_registrations" : undefined

export default mongoose.model("PaidRegistration", paidRegistrationSchema, collection)
