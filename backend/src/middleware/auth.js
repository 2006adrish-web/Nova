const cookie = require("cookie");
const jwt = require("jsonwebtoken");
const env = require("../config/env");
const { COOKIE_NAME } = require("../constants");
const User = require("../models/User");

async function resolveUserFromToken(token) {
  if (!token) {
    return null;
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    return await User.findById(payload.userId);
  } catch (error) {
    return null;
  }
}

async function optionalAuth(req, res, next) {
  req.user = await resolveUserFromToken(req.cookies?.[COOKIE_NAME]);
  next();
}

async function requireAuth(req, res, next) {
  const user = await resolveUserFromToken(req.cookies?.[COOKIE_NAME]);

  if (!user) {
    res.status(401).json({ message: "Authentication required." });
    return;
  }

  req.user = user;
  next();
}

async function authenticateSocket(socket, next) {
  const parsedCookies = cookie.parse(socket.handshake.headers?.cookie || "");
  const user = await resolveUserFromToken(parsedCookies[COOKIE_NAME]);

  if (!user) {
    next(new Error("Authentication required."));
    return;
  }

  socket.data.user = user;
  next();
}

module.exports = {
  authenticateSocket,
  optionalAuth,
  requireAuth,
  resolveUserFromToken
};
