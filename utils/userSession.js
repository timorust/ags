import { createHash, randomBytes } from "node:crypto"
import UserSession from "../model/userSession.model.js"

const cookieName = "ags_session"
const sessionDuration = 7 * 24 * 60 * 60 * 1000
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production" || process.env.RENDER === "true",
  sameSite: "lax",
  path: "/",
}

const hashToken = token => createHash("sha256").update(token).digest("hex")

function requestSessionId(req) {
  const cookie = (req.get("Cookie") || "").split(";").map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`))
  const token = cookie?.slice(cookieName.length + 1)
  return /^[A-Za-z0-9_-]{43}$/.test(token || "") ? hashToken(token) : null
}

export async function startSession(req, res, userId) {
  const priorSession = requestSessionId(req)
  if (priorSession) await UserSession.deleteOne({ _id: priorSession })
  const token = randomBytes(32).toString("base64url")
  await UserSession.create({
    _id: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + sessionDuration),
  })
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionDuration })
}

export function findSession(req) {
  const id = requestSessionId(req)
  return id && UserSession.findOne({ _id: id, expiresAt: { $gt: new Date() } }).lean()
}

export async function endSession(req, res) {
  const id = requestSessionId(req)
  if (id) await UserSession.deleteOne({ _id: id })
  res.clearCookie(cookieName, cookieOptions)
}
