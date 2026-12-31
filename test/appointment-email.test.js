import assert from "node:assert/strict"
import test from "node:test"
import nodemailer from "nodemailer"
import AppointmentSlot from "../model/appointmentSlot.model.js"
import DoctorProfile from "../model/doctorProfile.model.js"
import User from "../model/user.model.js"
import { buildAppointmentEmail, deliverNextAppointmentEmail, startAppointmentEmails } from "../utils/appointmentEmail.js"

const doctor = { displayName: "Dr. Example <Clinic>", clinic: "Example Clinic", city: "Baku" }
const slot = { _id: "676bace0326a947b99e7b610", doctorId: "676bace0326a947b99e7b611", startsAt: new Date("2027-01-02T05:30:00Z") }
const event = { _id: "676bace0326a947b99e7b612", userId: "676bace0326a947b99e7b613", type: "rescheduled", previousStartsAt: new Date("2027-01-02T04:30:00Z"), attempts: 0 }
const inbox = "patient@example.invalid"

test("reschedule email shows old and new clinic times and escapes dynamic HTML", () => {
    const message = buildAppointmentEmail(slot, event, doctor, inbox, "ags@example.invalid")
    assert.equal(message.to, inbox)
    assert.equal(message.messageId, `<ags-appointment-${event._id}@ags-az.com>`)
    assert.match(message.text, /Previous time: .*08:30/)
    assert.match(message.text, /New time: .*09:30 \(Asia\/Baku\)/)
    assert.ok(message.html.includes("Dr. Example &lt;Clinic&gt;"))
    assert.ok(!message.html.includes("<Clinic>"))
})

function mockQueue(t, claimed = true) {
    t.mock.method(AppointmentSlot, "updateMany", async () => ({}))
    t.mock.method(AppointmentSlot, "findOne", () => ({ select: () => ({ lean: async () => ({ ...slot, notifications: [event] }) }) }))
    t.mock.method(User, "findById", () => ({ select: () => ({ lean: async () => ({ email: inbox }) }) }))
    t.mock.method(DoctorProfile, "findById", () => ({ select: () => ({ lean: async () => doctor }) }))
    const updates = []
    t.mock.method(AppointmentSlot, "updateOne", async (filter, update) => {
        updates.push(update.$set)
        const match = filter.notifications.$elemMatch
        return { matchedCount: match.state === "pending" && !claimed ? 0 : 1 }
    })
    return updates
}

function mockMailSettings(t, { username, sender }) {
    const settings = { APPOINTMENT_EMAILS_ENABLED: "true", EMAIL_USER: username, APPOINTMENT_EMAIL_FROM: sender }
    for (const [key, value] of Object.entries(settings)) {
        const previous = process.env[key]
        t.after(() => {
            if (previous === undefined) delete process.env[key]
            else process.env[key] = previous
        })
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
    }
}

for (const [title, username, sender, expected] of [
    ["uses the configured sender with a separate SMTP username", "sandbox-account", "appointments@example.invalid", "appointments@example.invalid"],
    ["uses an existing email-based SMTP username when no sender is configured", "legacy@example.invalid", undefined, "legacy@example.invalid"],
]) {
    test(`the appointment email worker ${title}`, { timeout: 2000 }, async t => {
        mockMailSettings(t, { username, sender })
        const updates = mockQueue(t)
        t.mock.method(globalThis, "setInterval", () => ({ unref() {} }))
        const sendMail = t.mock.fn(async () => ({ accepted: [inbox] }))
        const createTransport = t.mock.method(nodemailer, "createTransport", () => ({ sendMail }))

        startAppointmentEmails()
        await new Promise(resolve => setImmediate(resolve))

        assert.equal(createTransport.mock.calls[0].arguments[0].auth.user, username)
        assert.equal(sendMail.mock.calls[0].arguments[0].from, expected)
        assert.equal(updates[1]["notifications.$.state"], "sent")
    })
}

test("an invalid sender leaves the queue untouched", t => {
    mockMailSettings(t, { username: "sandbox-account" })
    const createTransport = t.mock.method(nodemailer, "createTransport", () => ({}))
    const findPending = t.mock.method(AppointmentSlot, "findOne", () => {})
    const logError = t.mock.method(console, "error", () => {})

    startAppointmentEmails()

    assert.equal(createTransport.mock.callCount(), 0)
    assert.equal(findPending.mock.callCount(), 0)
    assert.match(logError.mock.calls[0].arguments[0], /APPOINTMENT_EMAIL_FROM/)
})

test("a worker that lost the claim does not call SMTP", async t => {
    mockQueue(t, false)
    const sendMail = t.mock.fn(async () => ({ accepted: [inbox] }))
    assert.equal(await deliverNextAppointmentEmail({ sendMail }, "ags@example.invalid"), false)
    assert.equal(sendMail.mock.callCount(), 0)
})

test("a delivery attempt with an uncertain outcome is marked unknown", async t => {
    const updates = mockQueue(t)
    await deliverNextAppointmentEmail({ sendMail: async () => { throw new Error("SMTP timed out") } }, "ags@example.invalid")
    assert.equal(updates[1]["notifications.$.state"], "unknown")
    assert.equal(updates[1]["notifications.$.nextAttemptAt"], undefined)
})

test("an explicit temporary SMTP rejection is scheduled for retry", async t => {
    const updates = mockQueue(t)
    await deliverNextAppointmentEmail({ sendMail: async () => { throw Object.assign(new Error("Mailbox temporarily unavailable"), { responseCode: 451 }) } }, "ags@example.invalid")
    assert.equal(updates[1]["notifications.$.state"], "pending")
    assert.ok(updates[1]["notifications.$.nextAttemptAt"] > new Date())
})
