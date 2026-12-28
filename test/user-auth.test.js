import assert from "node:assert/strict"
import test from "node:test"
import bcrypt from "bcryptjs"
import User from "../model/user.model.js"
import UserSession from "../model/userSession.model.js"

process.env.NODE_ENV = "production"
const { login, logout, currentUser, signup } = await import("../controller/user.controller.js")
const user = {
  _id: "676bace0326a947b99e7b610",
  fullname: "Test User",
  email: "user@example.invalid",
  password: await bcrypt.hash("known-fixture-password", 4),
}

const request = (body = {}, cookie) => ({ body, get: header => header === "Cookie" ? cookie : undefined })
const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this },
  json(data) { this.data = data; return this },
  sendStatus(code) { return this.status(code) },
  cookie(name, token, options) { this.sessionCookie = { name, token, options } },
  clearCookie(name, options) { this.clearedCookie = { name, options } },
})

test("login rejects invalid credentials without creating a session", async t => {
  const find = t.mock.method(User, "findOne", async () => null)
  const create = t.mock.method(UserSession, "create", async () => null)
  const malformed = response()
  await login(request({ email: {}, password: "invalid" }), malformed)
  assert.equal(malformed.statusCode, 401)
  assert.equal(find.mock.callCount(), 0)

  const unknown = response()
  await login(request({ email: user.email, password: "wrong" }), unknown)
  assert.equal(unknown.statusCode, 401)
  assert.equal(unknown.data.message, "Invalid username or password")
  assert.equal(create.mock.callCount(), 0)
})

test("login sets a secure cookie, me authenticates it, and logout revokes it", async t => {
  const stored = new Map()
  t.mock.method(User, "findOne", async () => user)
  t.mock.method(User, "findById", () => ({ select: () => ({ lean: async () => user }) }))
  t.mock.method(UserSession, "create", async entry => stored.set(entry._id, entry))
  t.mock.method(UserSession, "findOne", ({ _id, expiresAt }) => ({
    lean: async () => {
      const session = stored.get(_id)
      return session?.expiresAt > expiresAt.$gt ? session : null
    },
  }))
  t.mock.method(UserSession, "deleteOne", async ({ _id }) => stored.delete(_id))

  const signedIn = response()
  await login(request({ email: user.email, password: "known-fixture-password" }), signedIn)
  const { name, token, options } = signedIn.sessionCookie
  const cookie = `${name}=${token}`
  assert.equal(signedIn.statusCode, 200)
  assert.ok(options.httpOnly && options.secure)
  assert.equal(options.sameSite, "lax")
  assert.equal(stored.size, 1)
  assert.equal(stored.has(token), false)
  assert.equal(signedIn.data.user.password, undefined)

  const me = response()
  await currentUser(request({}, cookie), me)
  assert.deepEqual(me.data.user, signedIn.data.user)

  const signedOut = response()
  await logout(request({}, cookie), signedOut)
  assert.equal(signedOut.statusCode, 204)
  assert.equal(signedOut.clearedCookie.name, name)
  assert.equal(stored.size, 0)

  const replay = response()
  await currentUser(request({}, cookie), replay)
  assert.equal(replay.statusCode, 401)
})

test("signup rejects a short password before querying user data", async t => {
  const find = t.mock.method(User, "findOne", async () => null)
  const res = response()
  await signup(request({ fullname: user.fullname, email: user.email, password: "short" }), res)
  assert.equal(res.statusCode, 400)
  assert.equal(find.mock.callCount(), 0)
})
