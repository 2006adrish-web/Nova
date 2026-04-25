const bcrypt = require("bcryptjs");
const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const User = require("../models/User");
const { DEFAULT_AVATAR, DEFAULT_BIO } = require("../constants");
const { optionalAuth } = require("../middleware/auth");
const { serializeUser } = require("../utils/serializers");
const { clearAuthCookie, setAuthCookie } = require("../utils/tokens");

const router = express.Router();

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

router.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const username = String(req.body.username || "").trim().toLowerCase();
    const email = String(req.body.email || "").trim().toLowerCase();
    const displayName = String(req.body.displayName || "").trim();
    const password = String(req.body.password || "").trim();

    if (username.length < 3 || !/^[a-z0-9_]+$/.test(username)) {
      res.status(400).json({ message: "Use at least 3 letters, numbers, or underscores for your username." });
      return;
    }

    if (!isValidEmail(email)) {
      res.status(400).json({ message: "Enter a valid email address." });
      return;
    }

    if (displayName.length < 2) {
      res.status(400).json({ message: "Display name must be at least 2 characters long." });
      return;
    }

    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      res.status(400).json({ message: "Password must be at least 8 characters and include letters and numbers." });
      return;
    }

    const existingUser = await User.findOne({
      $or: [{ username }, { email }]
    });

    if (existingUser) {
      res.status(409).json({ message: "That username or email is already in use." });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      username,
      email,
      displayName,
      bio: DEFAULT_BIO,
      avatarUrl: DEFAULT_AVATAR,
      passwordHash
    });

    setAuthCookie(res, user._id);
    res.status(201).json({
      user: serializeUser(user, { includeEmail: true })
    });
  })
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const identifier = String(req.body.identifier || req.body.username || "").trim().toLowerCase();
    const password = String(req.body.password || "").trim();

    const user = await User.findOne(identifier.includes("@") ? { email: identifier } : { username: identifier });

    if (!user) {
      res.status(401).json({ message: "No account found with those credentials." });
      return;
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      res.status(401).json({ message: "Incorrect password." });
      return;
    }

    setAuthCookie(res, user._id);
    res.json({
      user: serializeUser(user, { includeEmail: true })
    });
  })
);

router.get(
  "/session",
  optionalAuth,
  asyncHandler(async (req, res) => {
    res.json({
      user: req.user ? serializeUser(req.user, { includeEmail: true }) : null
    });
  })
);

router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    clearAuthCookie(res);
    res.json({ ok: true });
  })
);

module.exports = router;
