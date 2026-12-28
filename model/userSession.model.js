import mongoose from "mongoose"

const userSessionSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
})

export default mongoose.model("UserSession", userSessionSchema)
