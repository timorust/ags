import AppointmentSlot from "../model/appointmentSlot.model.js"
import DoctorProfile from "../model/doctorProfile.model.js"
import { bookingWindow } from "./appointmentTime.js"
import { appointmentNotification } from "./appointmentNotification.js"

export const changeNoticeHours = 2
export const validReference = value => typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)

export function ownedBooking(userId, reference) {
    return { "booking.userId": userId, $or: [
        { "booking.reference": reference }, { "booking.requestId": reference },
    ] }
}

function changeableSlot(slotId, userId, reference, now) {
    return { _id: slotId, status: "booked", ...ownedBooking(userId, reference),
        startsAt: { $gt: new Date(+now + changeNoticeHours * 3600000) } }
}

function releaseSlot(userId, reference, now, status, targetSlotId) {
    return {
        $set: { status: "open" },
        $unset: { booking: 1 },
        $push: {
            changes: { userId, reference, status, targetSlotId, changedAt: now },
            ...(status === "cancelled" && { notifications: appointmentNotification("cancelled", userId, now) }),
        },
    }
}

function priorChange(slotId, userId, reference, status, targetSlotId) {
    return AppointmentSlot.exists({ _id: slotId, changes: { $elemMatch: {
        userId, reference, status, ...(targetSlotId && { targetSlotId }),
    } } })
}

export async function cancelAppointment(slotId, userId, reference) {
    const now = new Date()
    const update = await AppointmentSlot.updateOne(changeableSlot(slotId, userId, reference, now),
        releaseSlot(userId, reference, now, "cancelled"))
    return update.matchedCount > 0 || Boolean(await priorChange(slotId, userId, reference, "cancelled"))
}

export async function rescheduleAppointment(slotId, targetSlotId, userId, reference) {
    if (await priorChange(slotId, userId, reference, "rescheduled", targetSlotId)) return "changed"
    try {
        const result = await AppointmentSlot.db.transaction(async session => {
            const now = new Date()
            const sourceFilter = changeableSlot(slotId, userId, reference, now)
            const source = await AppointmentSlot.findOne(sourceFilter).session(session).lean()
            if (!source) return "unavailable"
            if (!await DoctorProfile.exists({ _id: source.doctorId, status: "active" }).session(session)) return "unavailable"

            const target = await AppointmentSlot.updateOne({
                _id: targetSlotId, doctorId: source.doctorId, status: "open", startsAt: bookingWindow(+now),
            }, {
                $set: { status: "booked", booking: { userId, reference, bookedAt: source.booking.bookedAt, bookedBy: source.booking.bookedBy } },
                $push: { notifications: appointmentNotification("rescheduled", userId, now, source.startsAt) },
            }, { session })
            if (!target.matchedCount) return "unavailable"

            const release = await AppointmentSlot.updateOne(sourceFilter,
                releaseSlot(userId, reference, now, "rescheduled", targetSlotId), { session })
            if (!release.matchedCount) throw new Error("The original slot changed during rescheduling")
            return "changed"
        })
        return result === "unavailable" && await priorChange(slotId, userId, reference, "rescheduled", targetSlotId) ? "changed" : result
    } catch (error) {
        if (error.code === 20) return "transactionsUnavailable"
        throw error
    }
}
