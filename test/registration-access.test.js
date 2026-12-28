import assert from "node:assert/strict"
import test from "node:test"

process.env.EMAIL_HOST = "smtp.example.invalid"
process.env.EMAIL_PORT = "2525"
process.env.EMAIL_USER = "test@example.invalid"
process.env.EMAIL_PASS = "test-only"

const { default: registrationRouter } = await import("../route/registration.route.js")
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

test("the registration form POST still reaches the registration handler", async t => {
  t.mock.method(Conference, "exists", async () => null)
  assert.deepEqual(await request("POST", "/", {}), {
    status: 400,
    data: { error: "All fields are required" },
  })
})
