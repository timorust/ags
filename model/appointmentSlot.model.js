import mongoose from "mongoose"

const bookingSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    bookedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reference: String,
    requestId: String,
    bookedAt: { type: Date, required: true },
}, { _id: false })

const changeSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reference: { type: String, required: true },
    status: { type: String, enum: ["booked", "cancelled", "rescheduled"], required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    requestKey: String,
    targetSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "AppointmentSlot" },
    changedAt: { type: Date, required: true },
}, { _id: false })

const notificationSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["booked", "rescheduled", "cancelled"], required: true },
    previousStartsAt: Date,
    state: { type: String, enum: ["pending", "sending", "sent", "failed", "unknown"], required: true },
    attempts: { type: Number, required: true },
    nextAttemptAt: { type: Date, required: true },
    claimedAt: Date,
    sentAt: Date,
})

const appointmentSlotSchema = new mongoose.Schema({
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "DoctorProfile", required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    status: { type: String, enum: ["open", "blocked", "booked"], default: "open", required: true },
    booking: bookingSchema,
    bookingRequests: { type: [String], default: undefined },
    changes: { type: [changeSchema], default: undefined },
    notifications: { type: [notificationSchema], default: undefined },
}, { timestamps: true })

appointmentSlotSchema.index({ doctorId: 1, startsAt: 1 }, { unique: true })
appointmentSlotSchema.index({ "booking.userId": 1, "booking.requestId": 1 }, {
    unique: true,
    partialFilterExpression: { "booking.requestId": { $type: "string" } },
})
appointmentSlotSchema.index({ bookingRequests: 1 }, {
    unique: true, partialFilterExpression: { "bookingRequests.0": { $exists: true } },
})
appointmentSlotSchema.index({ "booking.userId": 1, "booking.reference": 1 })
appointmentSlotSchema.index({ "changes.userId": 1, "changes.status": 1 })
appointmentSlotSchema.index({ "notifications.state": 1, "notifications.nextAttemptAt": 1 })

export default mongoose.model("AppointmentSlot", appointmentSlotSchema)
