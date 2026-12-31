import { Types } from "mongoose"

export function appointmentNotification(type, userId, now, previousStartsAt) {
    return { _id: new Types.ObjectId(), userId, type, previousStartsAt, state: "pending", attempts: 0, nextAttemptAt: now }
}
