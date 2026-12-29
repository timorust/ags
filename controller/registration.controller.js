import { isObjectIdOrHexString } from "mongoose"
import Conference from "../model/conference.model.js"
import Registration from "../model/registration.model.js"
import { findLatestOpenFreeConference } from "../utils/conferenceRegistration.js"
import { sendRegistrationEmail } from "../utils/email.js"

const textFields = ["firstName", "lastName", "phone", "lecture", "email", "identityCard", "finCode"]
const registrationClosed = res => res.status(409).json({
    code: "REGISTRATION_CLOSED",
    error: "Registration is not open for this conference.",
})

export const createRegistration = async (req, res) => {
    const body = req.body || {}
    const { conferenceId } = body
    if (!isObjectIdOrHexString(conferenceId)) {
        return res.status(400).json({ error: "A valid conference ID is required" })
    }
    const age = typeof body.age === "number" || typeof body.age === "string" ? Number(body.age) : NaN
    const fields = Object.fromEntries(textFields.map(key => [key, typeof body[key] === "string" ? body[key].trim() : ""]))
    if (Object.values(fields).some(value => !value) || !Number.isSafeInteger(age) || age <= 0) {
        return res.status(400).json({ error: "All fields are required" })
    }
    if (!/^[^\s@,;<>"()]+@[^\s@,;<>"()]+$/.test(fields.email)) {
        return res.status(400).json({ error: "Enter a valid email address" })
    }

    try {
        const conferences = await Conference.find({ category: "Free", paymentEnabled: { $ne: true } })
            .select("name category paymentEnabled eventStartsAt registrationOpensAt registrationClosesAt").lean()
        const conference = findLatestOpenFreeConference(conferences)
        if (!conference || !conference._id.equals(conferenceId)) return registrationClosed(res)

        await Registration.init()
        if (findLatestOpenFreeConference(conferences) !== conference) return registrationClosed(res)

        const registration = { ...fields, age, email: fields.email.toLowerCase(), conferenceId: conference._id }
        await Registration.create(registration)
        await sendRegistrationEmail({ ...registration, conferenceName: conference.name })
        return res.status(201).json({ message: "Registration successful!" })
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ code: "ALREADY_REGISTERED", error: "You are already registered for this conference." })
        }
        console.error("Error creating registration:", error.name)
        return res.status(500).json({ error: "Internal server error" })
    }
}
