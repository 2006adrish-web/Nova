const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const upload = require("../middleware/upload");
const { requireAuth } = require("../middleware/auth");
const User = require("../models/User");
const Post = require("../models/Post");
const Story = require("../models/Story");
const { DEFAULT_BIO } = require("../constants");
const { destroyAsset, uploadBuffer } = require("../utils/cloudinaryUpload");
const { serializeUser } = require("../utils/serializers");
const { emitFeedChanged, emitUserChanged } = require("../services/realtime");

const router = express.Router();
const searchUserSelect = "username displayName bio avatarUrl createdAt";

router.get(
  "/search",
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = String(req.query.q || "").trim();
    const filter = query
      ? {
          $or: [
            { username: { $regex: query, $options: "i" } },
            { displayName: { $regex: query, $options: "i" } }
          ]
        }
      : {};

    const users = await User.find(filter).sort({ createdAt: -1 }).limit(20).select(searchUserSelect);

    res.json({
      users: users.map((user) => serializeUser(user, { includeEmail: String(user._id) === String(req.user._id) }))
    });
  })
);

router.get(
  "/:username",
  requireAuth,
  asyncHandler(async (req, res) => {
    const username = String(req.params.username || "").trim().toLowerCase();
    const user = await User.findOne({ username });

    if (!user) {
      res.status(404).json({ message: "User not found." });
      return;
    }

    const [postCount, storyCount, savedCount] = await Promise.all([
      Post.countDocuments({ author: user._id }),
      Story.countDocuments({ author: user._id, expiresAt: { $gt: new Date() } }),
      String(user._id) === String(req.user._id) ? Post.countDocuments({ savedBy: user._id }) : Promise.resolve(0)
    ]);

    res.json({
      user: serializeUser(user, { includeEmail: String(user._id) === String(req.user._id) }),
      counts: {
        posts: postCount,
        stories: storyCount,
        saved: savedCount
      },
      isCurrentUser: String(user._id) === String(req.user._id)
    });
  })
);

router.patch(
  "/me",
  requireAuth,
  upload.single("avatar"),
  asyncHandler(async (req, res) => {
    const displayName = String(req.body.displayName || "").trim();
    const bio = String(req.body.bio || "").trim();

    if (displayName.length < 2) {
      res.status(400).json({ message: "Display name must be at least 2 characters long." });
      return;
    }

    req.user.displayName = displayName;
    req.user.bio = bio || DEFAULT_BIO;

    if (req.file) {
      if (!req.file.mimetype.startsWith("image/")) {
        res.status(400).json({ message: "Profile images must be image files." });
        return;
      }

      const uploaded = await uploadBuffer(req.file, "nova/avatars");

      if (req.user.avatarPublicId) {
        await destroyAsset(req.user.avatarPublicId, "image");
      }

      req.user.avatarUrl = uploaded.url;
      req.user.avatarPublicId = uploaded.publicId;
    }

    await req.user.save();

    const io = req.app.get("io");
    emitUserChanged(io, {
      username: req.user.username
    });
    emitFeedChanged(io, {
      username: req.user.username
    });

    res.json({
      user: serializeUser(req.user, { includeEmail: true })
    });
  })
);

module.exports = router;
