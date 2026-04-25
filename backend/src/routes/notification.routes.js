const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const { requireAuth } = require("../middleware/auth");
const Notification = require("../models/Notification");
const { serializeNotification } = require("../utils/serializers");

const router = express.Router();
const actorSelect = "username displayName bio avatarUrl createdAt";

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({
        recipient: req.user._id
      })
        .sort({ createdAt: -1 })
        .limit(30)
        .populate({ path: "actor", select: actorSelect }),
      Notification.countDocuments({
        recipient: req.user._id,
        read: false
      })
    ]);

    res.json({
      unreadCount,
      notifications: notifications.map(serializeNotification)
    });
  })
);

router.post(
  "/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    await Notification.updateMany(
      {
        recipient: req.user._id,
        read: false
      },
      {
        $set: {
          read: true
        }
      }
    );

    res.json({ ok: true });
  })
);

module.exports = router;
