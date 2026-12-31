import express from "express"
import { isObjectIdOrHexString } from "mongoose"
import DoctorProfile from "../model/doctorProfile.model.js"
import AppointmentSlot from "../model/appointmentSlot.model.js"
import User from "../model/user.model.js"
import { findSession } from "../utils/userSession.js"
import { bookingWindow, calendarWindow, clinicTimeZone, openingSlots } from "../utils/appointmentTime.js"
import { cancelAppointment, changeNoticeHours, ownedBooking, rescheduleAppointment, validReference } from "../utils/appointmentChanges.js"
import { appointmentNotification } from "../utils/appointmentNotification.js"
import { bookForPatient, describePatient, issuePatientCode, validPatientCode } from "../utils/secretaryBooking.js"

const router = express.Router()
const publicFields = "displayName specialty clinic city"
const appointmentFields = "doctorId startsAt endsAt"

function safeRoute(handler) {
    return async (req, res) => {
        try {
            await handler(req, res)
        } catch (error) {
            if (error.code === 11000) return res.status(409).json({ code: "PROFILE_EXISTS" })
            console.error("Doctor profile request failed", error.name)
            return res.sendStatus(500)
        }
    }
}

async function signedInUser(req) {
    const session = await findSession(req)
    if (!session || !await User.exists({ _id: session.userId })) return null
    return String(session.userId)
}

function calendarAccess(userId) {
    return { status: "active", $or: [{ userId }, { secretaryIds: userId }] }
}

function requireCalendarAccess(handler) {
    return safeRoute(async (req, res) => {
        const userId = await signedInUser(req)
        if (!userId) return res.sendStatus(401)
        if (!isObjectIdOrHexString(req.params.id)) return res.sendStatus(400)
        const profile = await DoctorProfile.findOne({ _id: req.params.id, ...calendarAccess(userId) })
            .select(`${publicFields} secretaryIds`).lean()
        if (!profile) return res.sendStatus(404)
        const { secretaryIds = [], ...doctor } = profile
        await handler(req, res, doctor, userId, secretaryIds.some(id => String(id) === userId))
    })
}

function requireSecretary(handler) {
    return requireCalendarAccess(async (req, res, doctor, userId, isSecretary) => {
        if (!isSecretary) return res.sendStatus(403)
        await handler(req, res, doctor, userId)
    })
}

function requireDoctorAdmin(handler) {
    return safeRoute(async (req, res) => {
        const userId = await signedInUser(req)
        if (!userId) return res.sendStatus(401)
        const adminIds = (process.env.AGS_DOCTOR_ADMIN_USER_IDS || "").split(",").map(id => id.trim())
        if (!adminIds.includes(userId)) return res.sendStatus(403)
        if (req.params.id !== undefined && !isObjectIdOrHexString(req.params.id)) return res.sendStatus(400)
        await handler(req, res, userId)
    })
}

router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store")
    next()
})

router.get("/", safeRoute(async (_req, res) => {
    const doctors = await DoctorProfile.find({ status: "active" }).select(publicFields).sort({ displayName: 1 }).lean()
    res.json(doctors)
}))

router.get("/profile", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const profile = await DoctorProfile.findOne({ userId }).select(`${publicFields} status`).lean()
    res.json({ profile })
}))

router.post("/profile", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const body = req.body || {}
    const fields = Object.fromEntries(publicFields.split(" ").map(key => [
        key, typeof body[key] === "string" ? body[key].trim() : "",
    ]))
    if (body.consentToPublish !== true || Object.values(fields).some(value => !value || value.length > 120)) {
        return res.status(400).json({ code: "INVALID_PROFILE" })
    }
    await DoctorProfile.init()
    const profile = await DoctorProfile.create({ ...fields, userId, consentedAt: new Date() })
    res.status(201).json({ profile: { ...fields, _id: profile._id, status: profile.status } })
}))

router.get("/workspace", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const doctors = await DoctorProfile.find(calendarAccess(userId)).select(`${publicFields} userId`).sort({ displayName: 1 }).lean()
    res.json(doctors.map(({ userId: owner, ...doctor }) => ({
        ...doctor, role: String(owner) === userId ? "doctor" : "secretary",
    })))
}))

router.get("/review/access", requireDoctorAdmin((_req, res) => res.sendStatus(204)))

router.get("/review", requireDoctorAdmin(async (_req, res) => {
    const profiles = await DoctorProfile.find().select(`${publicFields} userId status consentedAt secretaryIds`)
        .sort({ displayName: 1 }).lean()
    const ids = profiles.flatMap(profile => [profile.userId, ...(profile.secretaryIds || [])])
    const accounts = ids.length ? await User.find({ _id: { $in: ids } }).select("fullname email").lean() : []
    const byId = new Map(accounts.map(account => [String(account._id), account]))
    res.json(profiles.map(profile => ({
        ...profile,
        account: byId.get(String(profile.userId)) || null,
        secretaries: (profile.secretaryIds || []).map(id => byId.get(String(id)) || { _id: id }),
    })))
}))

router.post("/review/accounts", requireDoctorAdmin(async (req, res) => {
    const address = typeof req.body?.email === "string" ? req.body.email.trim() : ""
    if (address.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(address)) return res.sendStatus(400)
    const accounts = await User.find({ email: address }).collation({ locale: "en", strength: 2 })
        .select("fullname email").limit(2).lean()
    if (accounts.length > 1) return res.sendStatus(409)
    if (!accounts.length) return res.sendStatus(404)
    res.json({ account: accounts[0] })
}))

router.patch("/:id/status", requireDoctorAdmin(async (req, res, adminId) => {
    const { status, confirmedProfessionalIdentity, expectedStatus } = req.body || {}
    if (status !== "suspended" && (status !== "active" || confirmedProfessionalIdentity !== true)) {
        return res.sendStatus(400)
    }
    if (expectedStatus !== undefined && !["pending", "active", "suspended"].includes(expectedStatus)) return res.sendStatus(400)
    const update = { status, reviewedBy: adminId, reviewedAt: new Date() }
    const query = expectedStatus === undefined
        ? DoctorProfile.findByIdAndUpdate(req.params.id, update, { new: true })
        : DoctorProfile.findOneAndUpdate({ _id: req.params.id, status: expectedStatus }, update, { new: true })
    const profile = await query.select(`${publicFields} status`).lean()
    if (!profile) return res.sendStatus(expectedStatus === undefined ? 404 : 409)
    res.json({ profile })
}))

router.put("/:id/secretaries", requireDoctorAdmin(async (req, res) => {
    const { secretaryIds, expectedSecretaryIds } = req.body || {}
    const validIds = ids => Array.isArray(ids) && ids.length <= 50 &&
        ids.every(id => typeof id === "string" && isObjectIdOrHexString(id))
    if (!validIds(secretaryIds) || (expectedSecretaryIds !== undefined && !validIds(expectedSecretaryIds))) {
        return res.sendStatus(400)
    }
    const uniqueIds = [...new Set(secretaryIds.map(id => id.toLowerCase()))]
    if (await User.countDocuments({ _id: { $in: uniqueIds } }) !== uniqueIds.length) return res.sendStatus(400)
    const filter = { _id: req.params.id }
    if (expectedSecretaryIds?.length) filter.secretaryIds = expectedSecretaryIds
    else if (expectedSecretaryIds) filter.$or = [{ secretaryIds: [] }, { secretaryIds: { $exists: false } }]
    const result = await DoctorProfile.updateOne(filter, { $set: { secretaryIds: uniqueIds } })
    return res.sendStatus(result.matchedCount ? 204 : expectedSecretaryIds === undefined ? 404 : 409)
}))

router.get("/:id/calendar", requireCalendarAccess(async (req, res, doctor, _userId, isSecretary) => {
    const startsAt = calendarWindow(req.query.from)
    if (!startsAt) return res.sendStatus(400)
    const slots = await AppointmentSlot.find({ doctorId: doctor._id, startsAt })
        .select("startsAt endsAt status").sort({ startsAt: 1 }).lean()
    res.json({ doctor, slots, timeZone: clinicTimeZone, canBookForPatient: isSecretary })
}))

router.post("/:id/calendar", requireCalendarAccess(async (req, res, doctor) => {
    const slots = openingSlots(req.body || {})
    if (!slots) return res.status(400).json({ code: "INVALID_AVAILABILITY" })
    await AppointmentSlot.init()
    try {
        await AppointmentSlot.bulkWrite(slots.map(slot => ({
            updateOne: {
                filter: { doctorId: doctor._id, startsAt: slot.startsAt },
                update: { $setOnInsert: { doctorId: doctor._id, ...slot, status: "open" } },
                upsert: true,
            },
        })), { ordered: false })
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ code: "CALENDAR_UPDATED" })
        throw error
    }
    res.sendStatus(204)
}))

router.patch("/:id/calendar/:slotId", requireCalendarAccess(async (req, res, doctor) => {
    const { status } = req.body || {}
    if (!isObjectIdOrHexString(req.params.slotId) || !["open", "blocked"].includes(status)) return res.sendStatus(400)
    const updated = await AppointmentSlot.updateOne({
        _id: req.params.slotId, doctorId: doctor._id, startsAt: { $gt: new Date() }, status: { $in: ["open", "blocked"] },
    }, { $set: { status } })
    if (!updated.matchedCount) return res.status(409).json({ code: "SLOT_UNAVAILABLE" })
    res.sendStatus(204)
}))

router.get("/:id/availability", safeRoute(async (req, res) => {
    if (!isObjectIdOrHexString(req.params.id)) return res.sendStatus(400)
    const doctor = await DoctorProfile.findOne({ _id: req.params.id, status: "active" }).select(publicFields).lean()
    if (!doctor) return res.sendStatus(404)
    const slots = await AppointmentSlot.find({ doctorId: doctor._id, status: "open", startsAt: bookingWindow() })
        .select("startsAt endsAt").sort({ startsAt: 1 }).lean()
    res.json({ doctor, slots, timeZone: clinicTimeZone })
}))

router.get("/appointments/me", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const slots = await AppointmentSlot.find({ $or: [
        { "booking.userId": userId, status: "booked" },
        { changes: { $elemMatch: { userId, status: "cancelled" } } },
    ] }).select(`${appointmentFields} status booking changes`).sort({ startsAt: 1 }).lean()
    const appointments = slots.flatMap(({ status, booking, changes, ...slot }) => [
        ...(status === "booked" && String(booking?.userId) === userId ? [{
            ...slot, reference: booking.reference || booking.requestId, status: "booked",
        }] : []),
        ...(changes || []).filter(change => change.status === "cancelled" && String(change.userId) === userId)
            .map(change => ({ ...slot, reference: change.reference, status: "cancelled" })),
    ])
    const doctors = await DoctorProfile.find({ _id: { $in: appointments.map(appointment => appointment.doctorId) } })
        .select(publicFields).lean()
    const profileById = new Map(doctors.map(doctor => [String(doctor._id), doctor]))
    res.json({
        timeZone: clinicTimeZone,
        appointments: appointments.map(({ doctorId, ...appointment }) => ({
            ...appointment, doctorId, doctor: profileById.get(String(doctorId)) || null,
            canChange: appointment.status === "booked" && +appointment.startsAt > Date.now() + changeNoticeHours * 3600000,
        })),
    })
}))

router.post("/:id/appointments/:slotId", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const { id, slotId } = req.params
    const { requestId } = req.body || {}
    if (!isObjectIdOrHexString(id) || !isObjectIdOrHexString(slotId) || !validReference(requestId)) return res.sendStatus(400)

    const reference = requestId.toLowerCase()
    const key = `${userId}:${reference}`
    const findReceipt = async () => {
        const original = await AppointmentSlot.findOne({ bookingRequests: key }).select(appointmentFields).lean()
        if (original) return original
        return AppointmentSlot.findOne({ $or: [
            { "booking.userId": userId, "booking.requestId": reference },
            { changes: { $elemMatch: { userId, reference } } },
        ] }).select(appointmentFields).lean()
    }
    const sendReceipt = async receipt => {
        if (String(receipt._id) !== slotId.toLowerCase() || String(receipt.doctorId) !== id.toLowerCase()) {
            return res.status(409).json({ code: "REQUEST_ALREADY_USED" })
        }
        const current = await AppointmentSlot.findOne({ status: "booked", ...ownedBooking(userId, reference) })
            .select(appointmentFields).lean()
        if (!current) return res.status(409).json({ code: "APPOINTMENT_CANCELLED" })
        return res.json({ appointment: current })
    }
    const existing = await findReceipt()
    if (existing) return sendReceipt(existing)
    if (!await DoctorProfile.exists({ _id: id, status: "active" })) return res.sendStatus(404)

    await AppointmentSlot.init()
    let appointment
    try {
        const now = new Date()
        appointment = await AppointmentSlot.findOneAndUpdate({
            _id: slotId, doctorId: id, status: "open", startsAt: bookingWindow(+now),
        }, {
            $set: { status: "booked", booking: { userId, reference, bookedAt: now } },
            $addToSet: { bookingRequests: key },
            $push: { notifications: appointmentNotification("booked", userId, now) },
        },
        { returnDocument: "after", runValidators: true }).select(appointmentFields).lean()
    } catch (error) {
        if (error.code !== 11000) throw error
    }
    if (appointment) return res.status(201).json({ appointment })
    const retry = await findReceipt()
    if (retry) return sendReceipt(retry)
    return res.status(409).json({ code: "SLOT_UNAVAILABLE" })
}))

router.post("/appointments/:slotId/cancel", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const { slotId } = req.params
    const { reference } = req.body || {}
    if (!isObjectIdOrHexString(slotId) || !validReference(reference)) return res.sendStatus(400)
    if (!await cancelAppointment(slotId, userId, reference.toLowerCase())) {
        return res.status(409).json({ code: "CHANGE_UNAVAILABLE" })
    }
    res.sendStatus(204)
}))

router.post("/appointments/:slotId/reschedule", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const { slotId } = req.params
    const { reference, targetSlotId } = req.body || {}
    if (!isObjectIdOrHexString(slotId) || typeof targetSlotId !== "string" || !isObjectIdOrHexString(targetSlotId) ||
        !validReference(reference) || slotId.toLowerCase() === targetSlotId.toLowerCase()) return res.sendStatus(400)
    const normalized = reference.toLowerCase()
    const result = await rescheduleAppointment(slotId, targetSlotId, userId, normalized)
    if (result === "transactionsUnavailable") return res.status(503).json({ code: "RESCHEDULE_UNAVAILABLE" })
    if (result !== "changed") return res.status(409).json({ code: "CHANGE_UNAVAILABLE" })
    res.sendStatus(204)
}))

router.post("/appointments/booking-code", safeRoute(async (req, res) => {
    const userId = await signedInUser(req)
    if (!userId) return res.sendStatus(401)
    const issued = await issuePatientCode(userId)
    if (!issued) return res.sendStatus(401)
    res.status(201).json(issued)
}))

router.post("/:id/secretary/patient", requireSecretary(async (req, res) => {
    const { code } = req.body || {}
    if (!validPatientCode(code)) return res.sendStatus(400)
    const patient = await describePatient(code)
    if (!patient) return res.status(404).json({ code: "INVALID_PATIENT_CODE" })
    res.json({ patient })
}))

router.post("/:id/secretary/appointments/:slotId", requireSecretary(async (req, res, doctor, secretaryId) => {
    const { slotId } = req.params
    const { code, confirmationId, requestId } = req.body || {}
    if (!isObjectIdOrHexString(slotId) || typeof confirmationId !== "string" || !isObjectIdOrHexString(confirmationId) ||
        !validReference(requestId) || !validPatientCode(code)) return res.sendStatus(400)
    const result = await bookForPatient({
        doctorId: String(doctor._id), slotId: slotId.toLowerCase(), secretaryId,
        confirmationId: confirmationId.toLowerCase(), code, requestId: requestId.toLowerCase(),
    })
    if (result === "booked") return res.sendStatus(204)
    if (result === "forbidden") return res.sendStatus(404)
    if (result === "unavailable") return res.status(503).json({ code: "ASSISTED_BOOKING_UNAVAILABLE" })
    res.status(409).json({ code: result === "invalidCode" ? "INVALID_PATIENT_CODE" : "SLOT_UNAVAILABLE" })
}))

router.use((_req, res) => res.sendStatus(404))

export default router
