const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    text: {
      type: String,
      trim: true,
      required: true,
      maxlength: 220
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    _id: true,
    versionKey: false
  }
);

const postSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    caption: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000
    },
    mediaUrl: {
      type: String,
      required: true
    },
    mediaPublicId: {
      type: String,
      required: true
    },
    mediaType: {
      type: String,
      enum: ["image", "video"],
      required: true
    },
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ],
    savedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ],
    comments: [commentSchema]
  },
  {
    timestamps: true,
    versionKey: false
  }
);

module.exports = mongoose.model("Post", postSchema);
