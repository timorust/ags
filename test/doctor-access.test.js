import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"
import DoctorProfile from "../model/doctorProfile.model.js"
import AppointmentSlot from "../model/appointmentSlot.model.js"
import User from "../model/user.model.js"
import UserSession from "../model/userSession.model.js"
import doctorRouter from "../route/doctor.route.js"

const actor = "676bace0326a947b99e7b611"
const owner = "676bace0326a947b99e7b612"
const profileId = "676bace0326a947b99e7b613"
const sessionToken = "a".repeat(43)

function request(method, url, body, cookie) {
    return new Promise((resolve, reject) => {
        const res = {
            statusCode: 200,
            set() { return this },
            setHeader() { return this },
            status(code) { this.statusCode = code; return this },
            sendStatus(code) { resolve({ status: code }) },
            json(data) { resolve({ status: this.statusCode, data }) },
        }
        const query = Object.fromEntries(new URL(url, "http://localhost").searchParams)
        doctorRouter({ method, url, query, body, get: () => cookie }, res, reject)
    })
}

function authenticate(t) {
    t.mock.method(User, "exists", async ({ _id }) => _id === actor)
    t.mock.method(UserSession, "findOne", ({ _id }) => ({
        lean: async () => _id === createHash("sha256").update(sessionToken).digest("hex") ? { userId: actor } : null,
    }))
    return `ags_session=${sessionToken}`
}

function setAdmin(t, userId) {
    const previous = process.env.AGS_DOCTOR_ADMIN_USER_IDS
    process.env.AGS_DOCTOR_ADMIN_USER_IDS = userId
    t.after(() => {
        if (previous === undefined) delete process.env.AGS_DOCTOR_ADMIN_USER_IDS
        else process.env.AGS_DOCTOR_ADMIN_USER_IDS = previous
    })
}

test("the public doctor directory requests only active profiles and public fields", async t => {
    t.mock.method(DoctorProfile, "find", filter => {
        assert.deepEqual(filter, { status: "active" })
        return { select(fields) {
            assert.equal(fields, "displayName specialty clinic city")
            return { sort: () => ({ lean: async () => [] }) }
        } }
    })
    assert.deepEqual(await request("GET", "/"), { status: 200, data: [] })
})

test("profile application requires consent and ignores client-supplied privileges", async t => {
    const cookie = authenticate(t)
    t.mock.method(DoctorProfile, "init", async () => {})
    const create = t.mock.method(DoctorProfile, "create", async entry => {
        assert.equal(entry.userId, actor)
        assert.equal(entry.status, undefined)
        assert.equal(entry.secretaryIds, undefined)
        assert.ok(entry.consentedAt instanceof Date)
        return { _id: profileId, status: "pending" }
    })
    const input = { displayName: "Doctor Test", specialty: "Ophthalmology", city: "Baku", clinic: "Example Clinic" }
    assert.equal((await request("POST", "/profile", input)).status, 401)
    assert.equal((await request("POST", "/profile", input, cookie)).status, 400)
    const result = await request("POST", "/profile", { ...input, consentToPublish: true, userId: owner, status: "active", secretaryIds: [actor] }, cookie)
    assert.equal(result.status, 201)
    assert.equal(result.data.profile.status, "pending")
    assert.equal(create.mock.callCount(), 1)
})

test("a secretary workspace is scoped to active assignments and omits internal user ids", async t => {
    const cookie = authenticate(t)
    t.mock.method(DoctorProfile, "find", filter => {
        assert.deepEqual(filter, { status: "active", $or: [{ userId: actor }, { secretaryIds: actor }] })
        return { select: () => ({ sort: () => ({ lean: async () => [{ _id: profileId, displayName: "Doctor Test", userId: owner }] }) }) }
    })
    assert.equal((await request("GET", "/workspace", undefined, `ags_session=${"b".repeat(43)}`)).status, 401)
    assert.deepEqual((await request("GET", "/workspace", undefined, cookie)).data, [
        { _id: profileId, displayName: "Doctor Test", role: "secretary" },
    ])
})

test("an ordinary account cannot approve a profile or assign itself", async t => {
    const cookie = authenticate(t)
    setAdmin(t, owner)
    const write = t.mock.method(DoctorProfile, "updateOne", async () => ({}))
    const review = t.mock.method(DoctorProfile, "findByIdAndUpdate", async () => ({}))
    assert.equal((await request("PUT", `/${profileId}/secretaries`, { secretaryIds: [actor] }, cookie)).status, 403)
    assert.equal((await request("PATCH", `/${profileId}/status`, { status: "active", confirmedProfessionalIdentity: true }, cookie)).status, 403)
    assert.equal(write.mock.callCount(), 0)
    assert.equal(review.mock.callCount(), 0)
})

test("an administrator must confirm review and can assign only existing accounts", async t => {
    const cookie = authenticate(t)
    setAdmin(t, actor)
    t.mock.method(DoctorProfile, "findByIdAndUpdate", (id, update) => {
        assert.equal(id, profileId)
        assert.equal(update.reviewedBy, actor)
        assert.equal(update.status, "active")
        return { select: () => ({ lean: async () => ({ status: update.status }) }) }
    })
    t.mock.method(User, "countDocuments", async ({ _id: { $in } }) => $in.filter(id => id === owner).length)
    t.mock.method(DoctorProfile, "updateOne", async (filter, update) => {
        assert.deepEqual(filter, { _id: profileId })
        assert.deepEqual(update, { $set: { secretaryIds: [owner] } })
        return { matchedCount: 1 }
    })
    assert.equal((await request("PATCH", `/${profileId}/status`, { status: "active" }, cookie)).status, 400)
    assert.equal((await request("PATCH", `/${profileId}/status`, { status: "active", confirmedProfessionalIdentity: true }, cookie)).status, 200)
    assert.equal((await request("PUT", `/${profileId}/secretaries`, { secretaryIds: [profileId] }, cookie)).status, 400)
    assert.equal((await request("PUT", `/${profileId}/secretaries`, { secretaryIds: [owner, owner] }, cookie)).status, 204)
})

test("account lookup for secretary assignment requires an administrator and a full email", async t => {
    const cookie = authenticate(t)
    const lookup = t.mock.method(User, "find", filter => {
        assert.deepEqual(filter, { email: "staff@example.invalid" })
        return { collation: () => ({ select: fields => {
            assert.equal(fields, "fullname email")
            return { limit: () => ({ lean: async () => [{ _id: owner, fullname: "Demo Staff", email: "staff@example.invalid" }] }) }
        } }) }
    })
    setAdmin(t, owner)
    assert.equal((await request("GET", "/review/access", undefined, cookie)).status, 403)
    assert.equal((await request("POST", "/review/accounts", { email: "staff@example.invalid" }, cookie)).status, 403)
    assert.equal(lookup.mock.callCount(), 0)
    process.env.AGS_DOCTOR_ADMIN_USER_IDS = actor
    assert.equal((await request("GET", "/review/access", undefined, cookie)).status, 204)
    assert.equal((await request("POST", "/review/accounts", { email: "staff" }, cookie)).status, 400)
    const result = await request("POST", "/review/accounts", { email: " staff@example.invalid " }, cookie)
    assert.deepEqual(result.data.account, { _id: owner, fullname: "Demo Staff", email: "staff@example.invalid" })
})

test("a stale admin screen cannot overwrite another administrator’s secretary assignments", async t => {
    const cookie = authenticate(t)
    setAdmin(t, actor)
    t.mock.method(User, "countDocuments", async () => 1)
    t.mock.method(DoctorProfile, "updateOne", async (filter, update) => {
        assert.deepEqual(filter, { _id: profileId, secretaryIds: [owner] })
        assert.deepEqual(update, { $set: { secretaryIds: [actor] } })
        return { matchedCount: 0 }
    })
    const result = await request("PUT", `/${profileId}/secretaries`, { secretaryIds: [actor], expectedSecretaryIds: [owner] }, cookie)
    assert.equal(result.status, 409)
})

function calendarProfile(t, allowed) {
    t.mock.method(DoctorProfile, "findOne", filter => {
        assert.deepEqual(filter, { _id: profileId, status: "active", $or: [{ userId: actor }, { secretaryIds: actor }] })
        return { select: () => ({ lean: async () => allowed ? { _id: profileId, displayName: "Doctor Test" } : null }) }
    })
}

test("direct calendar access by an unassigned account never queries or changes slots", async t => {
    const cookie = authenticate(t)
    calendarProfile(t, false)
    const read = t.mock.method(AppointmentSlot, "find", () => {})
    const write = t.mock.method(AppointmentSlot, "updateOne", async () => {})
    assert.equal((await request("GET", `/${profileId}/calendar?from=2027-01-02`, undefined, cookie)).status, 404)
    assert.equal((await request("PATCH", `/${profileId}/calendar/${owner}`, { status: "blocked" }, cookie)).status, 404)
    assert.equal(read.mock.callCount(), 0)
    assert.equal(write.mock.callCount(), 0)
})

test("calendar reads use the clinic's week boundaries and exclude private fields", async t => {
    const cookie = authenticate(t)
    calendarProfile(t, true)
    t.mock.method(AppointmentSlot, "find", filter => {
        assert.equal(filter.doctorId, profileId)
        assert.equal(filter.startsAt.$gte.toISOString(), "2027-01-01T20:00:00.000Z")
        assert.equal(filter.startsAt.$lt.toISOString(), "2027-01-08T20:00:00.000Z")
        return { select: fields => {
            assert.equal(fields, "startsAt endsAt status")
            return { sort: () => ({ lean: async () => [] }) }
        } }
    })
    const result = await request("GET", `/${profileId}/calendar?from=2027-01-02`, undefined, cookie)
    assert.equal(result.status, 200)
    assert.equal(result.data.timeZone, "Asia/Baku")
    assert.equal((await request("GET", `/${profileId}/calendar?from=2027-02-30`, undefined, cookie)).status, 400)
})

test("opening a range inserts missing half-hour slots without reopening existing blocks", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-01T12:00:00Z") })
    const cookie = authenticate(t)
    calendarProfile(t, true)
    t.mock.method(AppointmentSlot, "init", async () => {})
    const bulkWrite = t.mock.method(AppointmentSlot, "bulkWrite", async entries => {
        assert.equal(entries.length, 2)
        assert.equal(entries[0].updateOne.filter.startsAt.toISOString(), "2027-01-02T05:00:00.000Z")
        assert.equal(entries[1].updateOne.filter.startsAt.toISOString(), "2027-01-02T05:30:00.000Z")
        assert.ok(entries.every(({ updateOne }) => updateOne.upsert && !updateOne.update.$set && updateOne.update.$setOnInsert.status === "open"))
    })
    const url = `/${profileId}/calendar`
    assert.equal((await request("POST", url, { date: "2027-01-02", start: "09:15", end: "10:00" }, cookie)).status, 400)
    assert.equal((await request("POST", url, { date: "2027-02-02", start: "09:00", end: "10:00" }, cookie)).status, 400)
    assert.equal((await request("POST", url, { date: "2027-01-02", start: "09:00", end: "10:00" }, cookie)).status, 204)
    assert.equal(bulkWrite.mock.callCount(), 1)
})

test("blocking a slot is scoped to that doctor, a future time and an unbooked state", async t => {
    const cookie = authenticate(t)
    calendarProfile(t, true)
    t.mock.method(AppointmentSlot, "updateOne", async (filter, update) => {
        assert.equal(filter._id, owner)
        assert.equal(filter.doctorId, profileId)
        assert.ok(filter.startsAt.$gt instanceof Date)
        assert.deepEqual(filter.status, { $in: ["open", "blocked"] })
        assert.deepEqual(update, { $set: { status: "blocked" } })
        return { matchedCount: 0 }
    })
    assert.equal((await request("PATCH", `/${profileId}/calendar/${owner}`, { status: "booked" }, cookie)).status, 400)
    assert.equal((await request("PATCH", `/${profileId}/calendar/${owner}`, { status: "blocked" }, cookie)).status, 409)
})

test("public availability exposes only open future slots and their times", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-01T12:00:00Z") })
    t.mock.method(DoctorProfile, "findOne", filter => {
        assert.deepEqual(filter, { _id: profileId, status: "active" })
        return { select: () => ({ lean: async () => ({ _id: profileId }) }) }
    })
    t.mock.method(AppointmentSlot, "find", filter => {
        assert.equal(filter.status, "open")
        assert.equal(filter.startsAt.$gt.toISOString(), "2027-01-01T12:00:00.000Z")
        assert.equal(filter.startsAt.$lte.toISOString(), "2027-01-31T12:00:00.000Z")
        return { select: fields => {
            assert.equal(fields, "startsAt endsAt")
            return { sort: () => ({ lean: async () => [] }) }
        } }
    })
    assert.equal((await request("GET", `/${profileId}/availability`)).status, 200)
})

test("only one patient can acquire a slot and a repeated request returns the same receipt", async t => {
    const otherToken = "b".repeat(43)
    const tokens = new Map([[sessionToken, actor], [otherToken, owner]].map(([token, id]) => [
        createHash("sha256").update(token).digest("hex"), id,
    ]))
    t.mock.method(UserSession, "findOne", ({ _id }) => ({ lean: async () => ({ userId: tokens.get(_id) }) }))
    t.mock.method(User, "exists", async ({ _id }) => [actor, owner].includes(_id))
    t.mock.method(DoctorProfile, "exists", async filter => filter._id === profileId && filter.status === "active")
    t.mock.method(AppointmentSlot, "init", async () => {})
    const receipt = { _id: owner, doctorId: profileId, startsAt: new Date("2027-01-02T05:00:00Z") }
    let stored
    t.mock.method(AppointmentSlot, "findOne", key => ({ select: () => ({ lean: async () => {
        if (!stored) return null
        if (key.bookingRequests === `${stored.userId}:${stored.reference}`) return receipt
        return key["booking.userId"] === stored.userId && key.$or?.some(entry => entry["booking.reference"] === stored.reference) ? receipt : null
    } }) }))
    t.mock.method(AppointmentSlot, "findOneAndUpdate", (filter, { $set }) => ({ select: () => ({ lean: async () => {
        assert.equal(filter.status, "open")
        assert.equal(filter.doctorId, profileId)
        assert.equal(filter._id, owner)
        assert.ok(filter.startsAt.$gt instanceof Date)
        if (stored) return null
        stored = $set.booking
        return receipt
    } }) }))

    const url = `/${profileId}/appointments/${owner}`
    const firstKey = "0f66e0c3-c963-44ca-a308-c5428c15d111"
    const otherKey = "0f66e0c3-c963-44ca-a308-c5428c15d112"
    assert.equal((await request("POST", url, { requestId: firstKey })).status, 401)
    const results = await Promise.all([
        request("POST", url, { requestId: firstKey, userId: owner }, `ags_session=${sessionToken}`),
        request("POST", url, { requestId: otherKey }, `ags_session=${otherToken}`),
    ])
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409])
    assert.equal(stored.userId, actor)
    const retry = await request("POST", url, { requestId: firstKey }, `ags_session=${sessionToken}`)
    assert.deepEqual(retry, { status: 200, data: { appointment: receipt } })
    const changed = await request("POST", `/${profileId}/appointments/${actor}`, { requestId: firstKey }, `ags_session=${sessionToken}`)
    assert.deepEqual(changed, { status: 409, data: { code: "REQUEST_ALREADY_USED" } })
})

test("the appointment list uses only the signed-in user's bookings", async t => {
    const cookie = authenticate(t)
    t.mock.method(AppointmentSlot, "find", filter => {
        assert.deepEqual(filter, { $or: [{ "booking.userId": actor, status: "booked" },
            { changes: { $elemMatch: { userId: actor, status: "cancelled" } } }] })
        return { select: fields => {
            assert.equal(fields, "doctorId startsAt endsAt status booking changes")
            return { sort: () => ({ lean: async () => [] }) }
        } }
    })
    t.mock.method(DoctorProfile, "find", () => ({ select: () => ({ lean: async () => [] }) }))
    assert.equal((await request("GET", "/appointments/me")).status, 401)
    const result = await request("GET", `/appointments/me?userId=${owner}`, undefined, cookie)
    assert.deepEqual(result.data, { timeZone: "Asia/Baku", appointments: [] })
})

test("cancellation requires ownership and at least two hours, and preserves an operation record", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-02T12:00:00Z") })
    const cookie = authenticate(t)
    const reference = "0f66e0c3-c963-44ca-a308-c5428c15d111"
    t.mock.method(AppointmentSlot, "updateOne", async (filter, update) => {
        assert.equal(filter["booking.userId"], actor)
        assert.equal(filter._id, owner)
        assert.equal(filter.startsAt.$gt.toISOString(), "2027-01-02T14:00:00.000Z")
        assert.deepEqual(update.$set, { status: "open" })
        assert.deepEqual(update.$unset, { booking: 1 })
        assert.equal(update.$push.changes.reference, reference)
        assert.equal(update.$push.changes.status, "cancelled")
        assert.equal(update.$push.notifications.type, "cancelled")
        assert.equal(update.$push.notifications.userId, actor)
        return { matchedCount: 1 }
    })
    const url = `/appointments/${owner}/cancel`
    assert.equal((await request("POST", url, { reference })).status, 401)
    assert.equal((await request("POST", url, { reference, userId: owner }, cookie)).status, 204)
})

test("a booked reschedule destination leaves the original slot untouched", async t => {
    const cookie = authenticate(t)
    const session = {}
    t.mock.method(AppointmentSlot, "exists", async () => null)
    t.mock.method(AppointmentSlot.db, "transaction", async callback => callback(session))
    t.mock.method(AppointmentSlot, "findOne", () => ({ session: () => ({
        lean: async () => ({ _id: owner, doctorId: profileId, booking: { bookedAt: new Date() } }),
    }) }))
    t.mock.method(DoctorProfile, "exists", () => ({ session: async () => ({ _id: profileId }) }))
    const update = t.mock.method(AppointmentSlot, "updateOne", async (filter, _update, options) => {
        assert.equal(options.session, session)
        assert.equal(filter._id, actor)
        assert.equal(filter.doctorId, profileId)
        assert.equal(filter.status, "open")
        return { matchedCount: 0 }
    })
    const result = await request("POST", `/appointments/${owner}/reschedule`, {
        reference: "0f66e0c3-c963-44ca-a308-c5428c15d111", targetSlotId: actor,
    }, cookie)
    assert.equal(result.status, 409)
    assert.equal(update.mock.callCount(), 1)
})
