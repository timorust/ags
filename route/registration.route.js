import express from "express"
import { createRegistration } from "../controller/registration.controller.js"

const router = express.Router()

router.post("/", createRegistration)
router.get("/registration", (_req, res) => res.sendStatus(404))

export default router
