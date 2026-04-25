const Notification = require("../models/Notification");
const { emitNotificationChanged } = require("./realtime");

async function createNotification(io, { recipientId, actorId = null, type, text, meta = {} }) {
  const notification = await Notification.create({
    recipient: recipientId,
    actor: actorId,
    type,
    text,
    meta
  });

  emitNotificationChanged(io, recipientId, {
    notificationId: String(notification._id),
    type
  });

  return notification;
}

module.exports = {
  createNotification
};
