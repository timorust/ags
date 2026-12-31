import mongoose from "mongoose";

const userSchema = mongoose.Schema({
    fullname: {
        type: String,
        required: true,
    },
    email: {
        type: String,
        required: true,
        unique: true,
    },
    password: {
        type: String,
        required: true,
    },
    appointmentCode: {
        type: new mongoose.Schema({ digest: String, expiresAt: Date }, { _id: false }),
        select: false,
    },
});
userSchema.index({ "appointmentCode.digest": 1 }, { unique: true, sparse: true });
const User = mongoose.model("User", userSchema);
export default User;
