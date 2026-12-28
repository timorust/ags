import bcrypt from "bcryptjs"
import User from "../model/user.model.js"
import { endSession, findSession, startSession } from "../utils/userSession.js"

const missingUserHash = bcrypt.hashSync("non-user comparison", 10)
const publicUser = user => ({ _id: user._id, fullname: user.fullname, email: user.email })
const invalidLogin = res => res.status(401).json({ message: "Invalid username or password" })
const internalError = res => res.status(500).json({ message: "Internal server error" })

export const signup = async (req, res) => {
  try {
    const { fullname, email, password } = req.body || {}
    const name = typeof fullname === "string" ? fullname.trim() : ""
    const address = typeof email === "string" ? email.trim().toLowerCase() : ""
    if (!name || name.length > 100 || address.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(address)) {
      return res.status(400).json({ message: "Enter a valid name and email" })
    }
    if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: "Use at least 12 characters and no more than 72 bytes for the password" })
    }

    const existing = await User.findOne({ email: address }).collation({ locale: "en", strength: 2 })
    if (existing) return res.status(409).json({ message: "User already exists" })

    const user = await User.create({ fullname: name, email: address, password: await bcrypt.hash(password, 10) })
    await startSession(req, res, user._id)
    return res.status(201).json({ message: "User created successfully", user: publicUser(user) })
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "User already exists" })
    console.error("Signup failed", error.name)
    return internalError(res)
  }
}

export const login = async (req, res) => {
  try {
    const { email, password } = req.body || {}
    if (typeof email !== "string" || !email.trim() || email.length > 254 ||
        typeof password !== "string" || !password || Buffer.byteLength(password) > 1024) {
      return invalidLogin(res)
    }

    const address = email.trim()
    const user = await User.findOne({ email: address }) ||
      (address.toLowerCase() !== address && await User.findOne({ email: address.toLowerCase() }))
    const matches = await bcrypt.compare(password, user?.password || missingUserHash)
    if (!user || !matches) return invalidLogin(res)

    await startSession(req, res, user._id)
    return res.status(200).json({ message: "Login successful", user: publicUser(user) })
  } catch (error) {
    console.error("Login failed", error.name)
    return internalError(res)
  }
}

export const currentUser = async (req, res) => {
  try {
    const session = await findSession(req)
    const user = session && await User.findById(session.userId).select("fullname email").lean()
    if (!user) return res.status(401).json({ message: "Authentication required" })
    return res.json({ user: publicUser(user) })
  } catch (error) {
    console.error("Session lookup failed", error.name)
    return internalError(res)
  }
}

export const logout = async (req, res) => {
  try {
    await endSession(req, res)
    return res.sendStatus(204)
  } catch (error) {
    console.error("Logout failed", error.name)
    return internalError(res)
  }
}
