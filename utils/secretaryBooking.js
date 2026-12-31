import { createHash, randomBytes, randomUUID } from "node:crypto"
import AppointmentSlot from "../model/appointmentSlot.model.js"
import DoctorProfile from "../model/doctorProfile.model.js"
import User from "../model/user.model.js"
import { appointmentNotification } from "./appointmentNotification.js"
import { bookingWindow } from "./appointmentTime.js"

const digestCode = code => createHash("sha256").update(code.toLowerCase()).digest("hex")
export const validPatientCode = code => typeof code === "string" && /^[a-f\d]{32}$/i.test(code)

export async function issuePatientCode(userId) {
    const code = randomBytes(16).toString("hex")
    const expiresAt = new Date(Date.now() + 10 * 60000)
    const { matchedCount } = await User.updateOne({ _id: userId }, {
        $set: { appointmentCode: { digest: digestCode(code), expiresAt } },
    })
    return matchedCount ? { code, expiresAt } : null
}

function activeCode(code, now) {
    return { "appointmentCode.digest": digestCode(code), "appointmentCode.expiresAt": { $gt: now } }
}

export async function describePatient(code) {
    const patient = await User.findOne(activeCode(code, new Date())).select("fullname email").lean()
    if (!patient) return null
    const initials = patient.fullname.trim().split(/\s+/).filter(Boolean).slice(0, 3).map(part => Array.from(part)[0]).join(".")
    return { initials, emailHint: `${Array.from(patient.email)[0]}•••`, confirmationId: patient._id }
}

export async function bookForPatient({ doctorId, slotId, secretaryId, confirmationId, code, requestId }) {
    const key = `staff:${secretaryId}:${requestId}`
    const reference = randomUUID()
    const replay = async () => {
        const original = await AppointmentSlot.findOne({ bookingRequests: key })
            .select({ doctorId: 1, changes: { $elemMatch: { requestKey: key } } }).lean()
        if (!original) return null
        return String(original._id) === slotId && String(original.doctorId) === doctorId &&
            String(original.changes?.[0]?.userId) === confirmationId ? "booked" : "conflict"
    }
    const prior = await replay()
    if (prior) return prior
    await AppointmentSlot.init()
    try {
        const result = await AppointmentSlot.db.transaction(async session => {
            const now = new Date()
            if (!await DoctorProfile.exists({ _id: doctorId, status: "active", secretaryIds: secretaryId }).session(session)) return "forbidden"
            const patient = await User.findOne({ _id: confirmationId, ...activeCode(code, now) }).select("_id").session(session).lean()
            if (!patient) return "invalidCode"

            const update = await AppointmentSlot.updateOne({
                _id: slotId, doctorId, status: "open", startsAt: bookingWindow(+now),
            }, {
                $set: { status: "booked", booking: { userId: patient._id, bookedBy: secretaryId, reference, bookedAt: now } },
                $addToSet: { bookingRequests: key },
                $push: {
                    changes: { userId: patient._id, actorId: secretaryId, requestKey: key, reference, status: "booked", changedAt: now },
                    notifications: appointmentNotification("booked", patient._id, now),
                },
            }, { session, runValidators: true })
            if (!update.matchedCount) return "conflict"

            const consumed = await User.updateOne({ _id: patient._id, ...activeCode(code, now) }, { $unset: { appointmentCode: 1 } }, { session })
            if (!consumed.matchedCount) throw new Error("The patient code changed during booking")
            return "booked"
        })
        return ["conflict", "invalidCode"].includes(result) ? await replay() || result : result
    } catch (error) {
        if (error.code === 20) return "unavailable"
        if (error.code === 11000) return await replay() || "conflict"
        throw error
    }
}
