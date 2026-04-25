const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const upload = require("../middleware/upload");
const { requireAuth } = require("../middleware/auth");
const Story = require("../models/Story");
const User = require("../models/User");
const { STORY_TTL_MS } = require("../constants");
const { destroyAsset, uploadBuffer } = require("../utils/cloudinaryUpload");
const { serializeStory } = require("../utils/serializers");
const { emitStoryChanged } = require("../services/realtime");

const router = express.Router();
const userSelect = "username displayName bio avatarUrl createdAt";

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const username = String(req.query.username || "").trim().toLowerCase();
    const filter = {
      expiresAt: {
        $gt: new Date()
      }
    };

    if (username) {
      const user = await User.findOne({ username });
      if (!user) {
        res.json({ stories: [] });
        return;
      }

      filter.author = user._id;
    }

    const stories = await Story.find(filter)
      .sort({ createdAt: -1 })
      .populate({ path: "author", select: userSelect });

    res.json({
      stories: stories.map(serializeStory)
    });
  })
);

router.post(
  "/",
  requireAuth,
  upload.single("storyMedia"),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ message: "Select an image or video for your story." });
      return;
    }

    if (!req.file.mimetype.startsWith("image/") && !req.file.mimetype.startsWith("video/")) {
      res.status(400).json({ message: "Stories only support image or video files." });
      return;
    }

    const uploaded = await uploadBuffer(req.file, "nova/stories");
    const story = await Story.create({
      author: req.user._id,
      mediaUrl: uploaded.url,
      mediaPublicId: uploaded.publicId,
      mediaType: req.file.mimetype.startsWith("video/") ? "video" : "image",
      expiresAt: new Date(Date.now() + STORY_TTL_MS)
    });

    const io = req.app.get("io");
    emitStoryChanged(io, {
      username: req.user.username
    });

    const hydratedStory = await Story.findById(story._id).populate({ path: "author", select: userSelect });

    res.status(201).json({
      story: serializeStory(hydratedStory)
    });
  })
);

router.delete(
  "/:storyId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const story = await Story.findById(req.params.storyId);

    if (!story) {
      res.status(404).json({ message: "Story not found." });
      return;
    }

    if (String(story.author) !== String(req.user._id)) {
      res.status(403).json({ message: "Only the owner can delete this story." });
      return;
    }

    await destroyAsset(story.mediaPublicId, story.mediaType === "video" ? "video" : "image");
    await story.deleteOne();

    const io = req.app.get("io");
    emitStoryChanged(io, {
      username: req.user.username
    });

    res.json({ ok: true });
  })
);

module.exports = router;
