import nodemailer from "nodemailer"
import AppointmentSlot from "../model/appointmentSlot.model.js"
import DoctorProfile from "../model/doctorProfile.model.js"
import User from "../model/user.model.js"
import { clinicTimeZone } from "./appointmentTime.js"

const titles = {
    booked: ["Appointment confirmed", "Qəbul təsdiqləndi"],
    rescheduled: ["Appointment rescheduled", "Qəbulun vaxtı dəyişdirildi"],
    cancelled: ["Appointment cancelled", "Qəbul ləğv edildi"],
}
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character])
const maxAttempts = 3
const claimTimeoutMs = 10 * 60 * 1000
const emailAddress = /^[^\s@,;<>"()\\]+@[^\s@,;<>"()\\]+$/

export function buildAppointmentEmail(slot, notification, doctor, email, from) {
    const [english, azeri] = titles[notification.type]
    const formatDate = (value, language) => new Intl.DateTimeFormat(language, {
        timeZone: clinicTimeZone, dateStyle: "full", timeStyle: "short", hourCycle: "h23",
    }).format(value)
    const sections = [
        { heading: english, language: "en", doctor: "Doctor", clinic: "Clinic", date: "Appointment time", previous: "Previous time", next: "New time" },
        { heading: azeri, language: "az", doctor: "Həkim", clinic: "Klinika", date: "Qəbulun vaxtı", previous: "Əvvəlki vaxt", next: "Yeni vaxt" },
    ].map(section => ({ ...section, rows: [
        [section.doctor, doctor.displayName],
        [section.clinic, `${doctor.clinic}, ${doctor.city}`],
        ...(notification.previousStartsAt ? [[section.previous, formatDate(notification.previousStartsAt, section.language)]] : []),
        [notification.previousStartsAt ? section.next : section.date, `${formatDate(slot.startsAt, section.language)} (${clinicTimeZone})`],
    ] }))

    return {
        from, to: email,
        messageId: `<ags-appointment-${notification._id}@ags-az.com>`,
        subject: `AGS | ${english} / ${azeri}`,
        text: sections.map(section => [section.heading, ...section.rows.map(([label, value]) => `${label}: ${value}`)].join("\n")).join("\n\n"),
        html: `<div style="max-width:600px;margin:auto;padding:24px;font-family:Arial,sans-serif;color:#0f172a">
            <div style="border-bottom:1px solid #e2e8f0;padding:8px 0;color:#854d0e;font-weight:bold">AGS</div>
            ${sections.map(section => `<section lang="${section.language}" style="margin-top:24px"><h2 style="color:#1e40af;font-size:20px">${escapeHtml(section.heading)}</h2>
                <dl>${section.rows.map(([label, value]) => `<dt style="font-weight:bold;margin-top:10px">${escapeHtml(label)}</dt><dd style="margin:2px 0">${escapeHtml(value)}</dd>`).join("")}</dl></section>`).join("")}
        </div>`,
    }
}

function completion(error, attempts) {
    const status = error.responseCode
    if (status >= 400 && status < 500 && attempts < maxAttempts) {
        return { state: "pending", nextAttemptAt: new Date(Date.now() + attempts * 60000) }
    }
    if (status >= 400 && status < 600) return { state: "failed" }
    return { state: "unknown" }
}

export async function deliverNextAppointmentEmail(transporter, from) {
    const now = new Date()
    const abandoned = { state: "sending", claimedAt: { $lt: new Date(+now - claimTimeoutMs) } }
    await AppointmentSlot.updateMany({ notifications: { $elemMatch: abandoned } }, {
        $set: { "notifications.$[event].state": "unknown" },
    }, { arrayFilters: [{ "event.state": abandoned.state, "event.claimedAt": abandoned.claimedAt }] })

    const pending = { state: "pending", nextAttemptAt: { $lte: now } }
    const slot = await AppointmentSlot.findOne({ notifications: { $elemMatch: pending } })
        .select({ doctorId: 1, startsAt: 1, notifications: { $elemMatch: pending } }).lean()
    if (!slot) return false
    const [event] = slot.notifications
    const selector = fields => ({ _id: slot._id, notifications: { $elemMatch: { _id: event._id, ...fields } } })
    const claim = await AppointmentSlot.updateOne(selector({ ...pending, attempts: event.attempts }), {
        $set: { "notifications.$.state": "sending", "notifications.$.claimedAt": now },
        $inc: { "notifications.$.attempts": 1 },
    })
    if (!claim.matchedCount) return false

    let result
    try {
        const [patient, doctor] = await Promise.all([
            User.findById(event.userId).select("email").lean(),
            DoctorProfile.findById(slot.doctorId).select("displayName clinic city").lean(),
        ])
        if (!doctor || !patient?.email || !emailAddress.test(patient.email)) {
            result = { state: "failed" }
        } else {
            const message = await transporter.sendMail(buildAppointmentEmail(slot, event, doctor, patient.email, from))
            result = message.accepted?.length === 1 ? { state: "sent", sentAt: new Date() } : { state: "unknown" }
        }
    } catch (error) {
        result = completion(error, event.attempts + 1)
    }
    const updates = Object.fromEntries(Object.entries(result).map(([field, value]) => [`notifications.$.${field}`, value]))
    await AppointmentSlot.updateOne(selector({ state: "sending", claimedAt: now }), { $set: updates })
    return true
}

export function startAppointmentEmails() {
    if (process.env.APPOINTMENT_EMAILS_ENABLED !== "true") return
    const { EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS, APPOINTMENT_EMAIL_FROM } = process.env
    const from = APPOINTMENT_EMAIL_FROM?.trim() || EMAIL_USER?.trim()
    if (!from || !emailAddress.test(from)) {
        console.error("Appointment emails require a valid sender address in APPOINTMENT_EMAIL_FROM")
        return
    }
    const transport = nodemailer.createTransport({
        host: EMAIL_HOST, port: Number(EMAIL_PORT), secure: Number(EMAIL_PORT) === 465,
        auth: { user: EMAIL_USER, pass: EMAIL_PASS },
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000,
    })
    let active = false
    async function poll() {
        if (active) return
        active = true
        try {
            await deliverNextAppointmentEmail(transport, from)
        } catch (error) {
            console.error("Appointment email delivery worker failed", error.name)
        } finally {
            active = false
        }
    }
    setInterval(poll, 5000).unref()
    void poll()
}
