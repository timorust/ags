import mongoose from "mongoose"

const RegistrationSchema = new mongoose.Schema({
	conferenceId: { type: mongoose.Schema.Types.ObjectId, ref: "Conference" },
	firstName: { type: String, required: true },
	lastName: { type: String, required: true },
	age: { type: Number, required: true },
	phone: { type: String, required: true },
	lecture: { type: String, required: true },
	email: { type: String, required: true },
	identityCard: { type: String, required: true },  
	finCode: { type: String, required: true },       
})

const conferenceRegistrations = {
	unique: true,
	partialFilterExpression: { conferenceId: { $type: "objectId" } },
}
RegistrationSchema.index({ conferenceId: 1, email: 1 }, conferenceRegistrations)
RegistrationSchema.index({ conferenceId: 1, identityCard: 1 }, conferenceRegistrations)

export default mongoose.models.Registration ||
	mongoose.model("Registration", RegistrationSchema)
