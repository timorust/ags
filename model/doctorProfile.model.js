import mongoose from "mongoose"

const profileText = { type: String, required: true, trim: true, maxlength: 120 }

const doctorProfileSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    displayName: profileText,
    specialty: profileText,
    clinic: profileText,
    city: profileText,
    status: { type: String, enum: ["pending", "active", "suspended"], default: "pending" },
    consentedAt: { type: Date, required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    secretaryIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
}, { timestamps: true })

export default mongoose.model("DoctorProfile", doctorProfileSchema)
