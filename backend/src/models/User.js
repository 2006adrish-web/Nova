const mongoose = require("mongoose");
const { DEFAULT_AVATAR, DEFAULT_BIO, DEFAULT_DISPLAY_NAME } = require("../constants");

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: /^[a-z0-9_]+$/
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      default: DEFAULT_DISPLAY_NAME
    },
    bio: {
      type: String,
      trim: true,
      default: DEFAULT_BIO
    },
    avatarUrl: {
      type: String,
      default: DEFAULT_AVATAR
    },
    avatarPublicId: {
      type: String,
      default: ""
    },
    passwordHash: {
      type: String,
      required: true
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    versionKey: false
  }
);

module.exports = mongoose.model("User", userSchema);
