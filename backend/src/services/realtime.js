function userRoom(userId) {
  return `user:${String(userId)}`;
}

function emitFeedChanged(io, payload = {}) {
  io.emit("feed:changed", payload);
}

function emitStoryChanged(io, payload = {}) {
  io.emit("story:changed", payload);
}

function emitUserChanged(io, payload = {}) {
  io.emit("user:changed", payload);
}

function emitNotificationChanged(io, userId, payload = {}) {
  io.to(userRoom(userId)).emit("notification:changed", payload);
}

function emitChatChanged(io, userIds, payload = {}) {
  userIds.forEach((userId) => {
    io.to(userRoom(userId)).emit("chat:changed", payload);
  });
}

module.exports = {
  emitChatChanged,
  emitFeedChanged,
  emitNotificationChanged,
  emitStoryChanged,
  emitUserChanged,
  userRoom
};
