import Conference from "../model/conference.model.js"
import { findLatestOpenFreeConference } from "../utils/conferenceRegistration.js"
import { externalConferences } from "../utils/externalConferences.js"
import { stripeDemoMode } from "../utils/stripeUtils.js"

export const getConference = async (req, res) => {
    try {
        const conferences = await Conference.find()
        const selected = findLatestOpenFreeConference(conferences)
        const catalog = conferences.map(item => ({
            ...item.toObject(),
            freeRegistrationAvailable: item === selected,
            ...(stripeDemoMode && { paymentDemo: true }),
        }))
        const storedEvents = new Set(catalog.map(item => item.name?.trim().toLowerCase()))
        const externalEvents = externalConferences.filter(item => !storedEvents.has(item.name.toLowerCase()))
        res.set("Cache-Control", "no-store")
        res.status(200).json([...catalog, ...externalEvents])
    } catch (error) {
        console.log("Error: ", error)
        res.status(500).json(error)
    }
}
