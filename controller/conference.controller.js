import Conference from "../model/conference.model.js"
import { stripeDemoMode } from "../utils/stripeUtils.js"

export const getConference = async (req, res) => {
    try {
        const conferences = await Conference.find()
        const conference = stripeDemoMode
            ? conferences.map(item => ({ ...item.toObject(), paymentDemo: item.paymentEnabled === true }))
            : conferences
        res.status(200).json(conference)
    } catch (error) {
        console.log("Error: ", error)
        res.status(500).json(error)
    }
}
