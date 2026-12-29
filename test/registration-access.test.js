import assert from "node:assert/strict"
import test, { mock } from "node:test"
import { Types } from "mongoose"
import nodemailer from "nodemailer"

process.env.EMAIL_HOST = "smtp.example.invalid"
process.env.EMAIL_PORT = "2525"
process.env.EMAIL_USER = "test@example.invalid"
process.env.EMAIL_PASS = "test-only"

const messages = []
const transport = mock.method(nodemailer, "createTransport", () => ({
  async sendMail(message) { messages.push(message); return { response: "test accepted" } },
}))
const { default: registrationRouter } = await import("../route/registration.route.js")
transport.mock.restore()
const { default: Registration } = await import("../model/registration.model.js")
const { default: Conference } = await import("../model/conference.model.js")

function request(method, url, body) {
  return new Promise((resolve, reject) => {
    const res = {
      setHeader() {},
      sendStatus(status) { resolve({ status }) },
      status(status) { this.statusCode = status; return this },
      json(data) { resolve({ status: this.statusCode, data }) },
    }
    registrationRouter({ method, url, body }, res, error => {
      reject(error || new Error("The registration router did not handle the request"))
    })
  })
}

test("the former public registration list returns 404 without reading registrations", async t => {
  const find = t.mock.method(Registration, "find", async () => [])
  for (const method of ["GET", "HEAD"]) {
    assert.deepEqual(await request(method, "/registration"), { status: 404 })
  }
  assert.equal(find.mock.callCount(), 0)
})

test("the registration form requires a conference ID before looking up availability", async t => {
  const find = t.mock.method(Conference, "find", () => null)
  assert.deepEqual(await request("POST", "/", {}), {
    status: 400,
    data: { error: "A valid conference ID is required" },
  })
  assert.equal(find.mock.callCount(), 0)
})

const open = {
  _id: new Types.ObjectId(),
  name: "Glaucoma & Research",
  category: "Free",
  eventStartsAt: new Date("2027-04-15T00:00:00Z"),
  registrationOpensAt: new Date("2027-03-01T00:00:00Z"),
  registrationClosesAt: new Date("2027-04-01T00:00:00Z"),
}
const fields = {
  firstName: "Test", lastName: "Attendee", age: "40", phone: "00000000",
  lecture: "3", email: "TEST@example.invalid", identityCard: "card", finCode: "testcode",
}

function mockCatalog(t, records) {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-03-15T00:00:00Z") })
  t.mock.method(Conference, "find", () => ({ select: () => ({ lean: async () => records }) }))
}

test("a valid registration stores the selected conference ID and names that conference in the email", async t => {
  mockCatalog(t, [open])
  t.mock.method(Registration, "init", async () => {})
  const create = t.mock.method(Registration, "create", async entry => entry)
  const messageCount = messages.length

  const result = await request("POST", "/", { ...fields, conferenceId: String(open._id) })
  assert.equal(result.status, 201)
  const saved = create.mock.calls[0].arguments[0]
  assert.equal(saved.conferenceId, open._id)
  assert.equal(saved.email, "test@example.invalid")
  assert.equal(saved.age, 40)
  assert.equal(messages.length, messageCount + 1)
  assert.match(messages.at(-1).html, /Glaucoma &amp; Research/)
  assert.doesNotMatch(messages.at(-1).html, /AGC-2025/)
})

test("the server rejects a closed or superseded conference without saving a registration", async t => {
  const older = { ...open, _id: new Types.ObjectId(), eventStartsAt: new Date("2027-04-10T00:00:00Z") }
  const closed = { ...older, _id: new Types.ObjectId(), registrationClosesAt: new Date("2027-03-14T00:00:00Z") }
  mockCatalog(t, [older, closed, open])
  const save = t.mock.method(Registration, "create", async () => {})

  for (const conference of [older, closed]) {
    const result = await request("POST", "/", { ...fields, conferenceId: String(conference._id) })
    assert.equal(result.status, 409)
    assert.equal(result.data.code, "REGISTRATION_CLOSED")
  }
  assert.equal(save.mock.callCount(), 0)
})

test("a duplicate registration for the same conference does not send another email", async t => {
  mockCatalog(t, [open])
  t.mock.method(Registration, "init", async () => {})
  t.mock.method(Registration, "create", async () => { throw Object.assign(new Error("duplicate"), { code: 11000 }) })
  const messageCount = messages.length
  const result = await request("POST", "/", { ...fields, conferenceId: String(open._id) })
  assert.equal(result.status, 409)
  assert.equal(result.data.code, "ALREADY_REGISTERED")
  assert.equal(messages.length, messageCount)
})
