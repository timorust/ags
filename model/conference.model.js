import mongoose from "mongoose"

const conferenceSchema = mongoose.Schema({
    name: String,
    price: Number,
    category: String,
    image: String,
    title: String,
    url: String,
    eventStartsAt: Date,
    registrationOpensAt: Date,
    registrationClosesAt: Date,
    paymentEnabled: {
        type: Boolean,
        default: false,
    },
})

conferenceSchema.pre("validate", function () {
    if (this.registrationOpensAt && this.registrationClosesAt &&
        this.registrationOpensAt >= this.registrationClosesAt) {
        this.invalidate("registrationClosesAt", "Registration must close after it opens")
    }
})

const Conference = mongoose.model("Conference", conferenceSchema)

export default Conference
