const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const { requireAuth } = require("../middleware/auth");
const Chat = require("../models/Chat");
const User = require("../models/User");
const { serializeChat, serializeChatSummary } = require("../utils/serializers");
const { emitChatChanged } = require("../services/realtime");
const { createNotification } = require("../services/notifications");

const router = express.Router();
const userSelect = "username displayName bio avatarUrl createdAt";

async function getChatWithParticipants(chatId) {
  return Chat.findById(chatId)
    .populate({ path: "participants", select: userSelect })
    .populate({ path: "messages.sender", select: userSelect });
}

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const chats = await Chat.find({
      participants: req.user._id
    })
      .sort({ updatedAt: -1 })
      .populate({ path: "participants", select: userSelect })
      .populate({ path: "messages.sender", select: userSelect });

    res.json({
      chats: chats.map((chat) => serializeChatSummary(chat, req.user._id))
    });
  })
);

router.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const username = String(req.body.username || "").trim().toLowerCase();
    const targetUser = await User.findOne({ username });

    if (!targetUser) {
      res.status(404).json({ message: "User not found." });
      return;
    }

    if (String(targetUser._id) === String(req.user._id)) {
      res.status(400).json({ message: "You cannot message yourself." });
      return;
    }

    let chat = await Chat.findOne({
      participants: {
        $all: [req.user._id, targetUser._id]
      },
      $expr: {
        $eq: [{ $size: "$participants" }, 2]
      }
    });

    if (!chat) {
      chat = await Chat.create({
        participants: [req.user._id, targetUser._id],
        messages: []
      });
    }

    const hydratedChat = await getChatWithParticipants(chat._id);
    res.json({
      chat: serializeChat(hydratedChat, req.user._id)
    });
  })
);

router.get(
  "/:chatId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const chat = await getChatWithParticipants(req.params.chatId);

    if (!chat || !chat.participants.some((participant) => String(participant._id) === String(req.user._id))) {
      res.status(404).json({ message: "Chat not found." });
      return;
    }

    res.json({
      chat: serializeChat(chat, req.user._id)
    });
  })
);

router.post(
  "/:chatId/messages",
  requireAuth,
  asyncHandler(async (req, res) => {
    const text = String(req.body.text || "").trim();

    if (!text) {
      res.status(400).json({ message: "Message cannot be empty." });
      return;
    }

    const chat = await Chat.findById(req.params.chatId);

    if (!chat || !chat.participants.some((participant) => String(participant) === String(req.user._id))) {
      res.status(404).json({ message: "Chat not found." });
      return;
    }

    chat.messages.push({
      sender: req.user._id,
      text
    });

    await chat.save();

    const recipient = chat.participants.find((participant) => String(participant) !== String(req.user._id));
    const io = req.app.get("io");

    if (recipient) {
      await createNotification(io, {
        recipientId: recipient,
        actorId: req.user._id,
        type: "message",
        text: `${req.user.displayName} sent you a new message.`,
        meta: {
          chatId: chat._id
        }
      });
    }

    emitChatChanged(io, chat.participants, {
      chatId: String(chat._id)
    });

    const hydratedChat = await getChatWithParticipants(chat._id);
    res.status(201).json({
      chat: serializeChat(hydratedChat, req.user._id)
    });
  })
);

module.exports = router;
