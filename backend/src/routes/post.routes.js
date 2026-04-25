const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const upload = require("../middleware/upload");
const { requireAuth } = require("../middleware/auth");
const Post = require("../models/Post");
const User = require("../models/User");
const { destroyAsset, uploadBuffer } = require("../utils/cloudinaryUpload");
const { serializePost } = require("../utils/serializers");
const { emitFeedChanged, emitUserChanged, userRoom } = require("../services/realtime");
const { createNotification } = require("../services/notifications");

const router = express.Router();
const userSelect = "username displayName bio avatarUrl createdAt";

async function fetchPostForViewer(postId, currentUserId) {
  const post = await Post.findById(postId)
    .populate({ path: "author", select: userSelect })
    .populate({ path: "comments.author", select: userSelect });

  return post ? serializePost(post, currentUserId) : null;
}

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const username = String(req.query.username || "").trim().toLowerCase();
    const savedOnly = String(req.query.saved || "").toLowerCase() === "true";
    const filter = {};

    if (username) {
      const user = await User.findOne({ username });
      if (!user) {
        res.json({ posts: [] });
        return;
      }

      filter.author = user._id;
    }

    if (savedOnly) {
      filter.savedBy = req.user._id;
    }

    const posts = await Post.find(filter)
      .sort({ createdAt: -1 })
      .populate({ path: "author", select: userSelect })
      .populate({ path: "comments.author", select: userSelect });

    res.json({
      posts: posts.map((post) => serializePost(post, req.user._id))
    });
  })
);

router.post(
  "/",
  requireAuth,
  upload.single("media"),
  asyncHandler(async (req, res) => {
    const caption = String(req.body.caption || "").trim();

    if (!req.file) {
      res.status(400).json({ message: "Select an image or video before publishing." });
      return;
    }

    if (!req.file.mimetype.startsWith("image/") && !req.file.mimetype.startsWith("video/")) {
      res.status(400).json({ message: "Posts only support image or video files." });
      return;
    }

    const uploaded = await uploadBuffer(req.file, "nova/posts");
    const post = await Post.create({
      author: req.user._id,
      caption,
      mediaUrl: uploaded.url,
      mediaPublicId: uploaded.publicId,
      mediaType: req.file.mimetype.startsWith("video/") ? "video" : "image"
    });

    const io = req.app.get("io");
    emitFeedChanged(io, {
      username: req.user.username
    });

    res.status(201).json({
      post: await fetchPostForViewer(post._id, req.user._id)
    });
  })
);

router.post(
  "/:postId/like",
  requireAuth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.postId);

    if (!post) {
      res.status(404).json({ message: "Post not found." });
      return;
    }

    const currentUserId = String(req.user._id);
    const liked = post.likes.some((entry) => String(entry) === currentUserId);

    post.likes = liked
      ? post.likes.filter((entry) => String(entry) !== currentUserId)
      : [...post.likes, req.user._id];

    await post.save();

    const io = req.app.get("io");
    if (!liked && String(post.author) !== currentUserId) {
      await createNotification(io, {
        recipientId: post.author,
        actorId: req.user._id,
        type: "like",
        text: `${req.user.displayName} liked your post.`,
        meta: {
          postId: post._id
        }
      });
    }

    emitFeedChanged(io, {
      username: req.user.username
    });

    res.json({
      post: await fetchPostForViewer(post._id, req.user._id)
    });
  })
);

router.post(
  "/:postId/save",
  requireAuth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.postId);

    if (!post) {
      res.status(404).json({ message: "Post not found." });
      return;
    }

    const currentUserId = String(req.user._id);
    const saved = post.savedBy.some((entry) => String(entry) === currentUserId);

    post.savedBy = saved
      ? post.savedBy.filter((entry) => String(entry) !== currentUserId)
      : [...post.savedBy, req.user._id];

    await post.save();

    const io = req.app.get("io");
    io.to(userRoom(req.user._id)).emit("user:changed", {
      username: req.user.username,
      scope: "saved-posts"
    });

    res.json({
      saved: !saved,
      post: await fetchPostForViewer(post._id, req.user._id)
    });
  })
);

router.post(
  "/:postId/comments",
  requireAuth,
  asyncHandler(async (req, res) => {
    const text = String(req.body.text || "").trim();
    const post = await Post.findById(req.params.postId);

    if (!post) {
      res.status(404).json({ message: "Post not found." });
      return;
    }

    if (!text) {
      res.status(400).json({ message: "Comment cannot be empty." });
      return;
    }

    post.comments.push({
      author: req.user._id,
      text
    });

    await post.save();

    const io = req.app.get("io");
    if (String(post.author) !== String(req.user._id)) {
      await createNotification(io, {
        recipientId: post.author,
        actorId: req.user._id,
        type: "comment",
        text: `${req.user.displayName} commented on your post.`,
        meta: {
          postId: post._id
        }
      });
    }

    emitFeedChanged(io, {
      username: req.user.username
    });

    res.status(201).json({
      post: await fetchPostForViewer(post._id, req.user._id)
    });
  })
);

router.delete(
  "/:postId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.postId);

    if (!post) {
      res.status(404).json({ message: "Post not found." });
      return;
    }

    if (String(post.author) !== String(req.user._id)) {
      res.status(403).json({ message: "Only the owner can delete this post." });
      return;
    }

    await destroyAsset(post.mediaPublicId, post.mediaType === "video" ? "video" : "image");
    await post.deleteOne();

    const io = req.app.get("io");
    emitFeedChanged(io, {
      username: req.user.username
    });
    io.to(userRoom(req.user._id)).emit("user:changed", {
      username: req.user.username
    });

    res.json({ ok: true });
  })
);

module.exports = router;
