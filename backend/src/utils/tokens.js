const jwt = require("jsonwebtoken");
const env = require("../config/env");
const { COOKIE_NAME } = require("../constants");

function createToken(userId) {
  return jwt.sign({ userId: String(userId) }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn
  });
}

function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: env.nodeEnv === "production" ? "none" : "lax",
    secure: env.nodeEnv === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
}

function setAuthCookie(res, userId) {
  res.cookie(COOKIE_NAME, createToken(userId), getCookieOptions());
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, getCookieOptions());
}

module.exports = {
  clearAuthCookie,
  createToken,
  setAuthCookie
};
