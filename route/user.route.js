import express from "express";
import { currentUser, login, logout, signup } from "../controller/user.controller.js";
const router = express.Router();

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.post("/signup", signup);
router.post("/login", login);
router.get("/me", currentUser);
router.post("/logout", logout);

export default router;
