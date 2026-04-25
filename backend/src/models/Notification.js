const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    type: {
      type: String,
      enum: ["like", "comment", "message"],
      required: true
    },
    text: {
      type: String,
      trim: true,
      required: true
    },
    meta: {
      postId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
        default: null
      },
      chatId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Chat",
        default: null
      }
    },
    read: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: {
      createdAt: true,
      updatedAt: false
    },
    versionKey: false
  }
);

module.exports = mongoose.model("Notification", notificationSchema);
