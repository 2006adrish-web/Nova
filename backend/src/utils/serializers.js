const { DEFAULT_AVATAR, DEFAULT_BIO, DEFAULT_DISPLAY_NAME } = require("../constants");

function idsEqual(left, right) {
  if (!left || !right) {
    return false;
  }

  return String(left) === String(right);
}

function serializeUser(user, options = {}) {
  if (!user) {
    return null;
  }

  const payload = {
    id: String(user._id),
    username: user.username,
    displayName: user.displayName || DEFAULT_DISPLAY_NAME,
    bio: user.bio || DEFAULT_BIO,
    avatar: user.avatarUrl || DEFAULT_AVATAR,
    createdAt: user.createdAt
  };

  if (options.includeEmail) {
    payload.email = user.email;
  }

  return payload;
}

function serializeComment(comment) {
  return {
    id: String(comment._id),
    username: comment.author?.username || "",
    text: comment.text,
    timestamp: comment.createdAt,
    author: serializeUser(comment.author)
  };
}

function serializePost(post, currentUserId = null) {
  const likeIds = (post.likes || []).map((entry) => String(entry._id || entry));
  const savedIds = (post.savedBy || []).map((entry) => String(entry._id || entry));

  return {
    id: String(post._id),
    username: post.author?.username || "",
    caption: post.caption || "",
    mediaUrl: post.mediaUrl,
    mediaType: post.mediaType,
    timestamp: post.createdAt,
    likeCount: likeIds.length,
    commentCount: post.comments?.length || 0,
    likedByCurrentUser: currentUserId ? likeIds.includes(String(currentUserId)) : false,
    savedByCurrentUser: currentUserId ? savedIds.includes(String(currentUserId)) : false,
    comments: (post.comments || []).map(serializeComment),
    author: serializeUser(post.author)
  };
}

function serializeStory(story) {
  return {
    id: String(story._id),
    username: story.author?.username || "",
    mediaUrl: story.mediaUrl,
    mediaType: story.mediaType,
    timestamp: story.createdAt,
    author: serializeUser(story.author)
  };
}

function serializeNotification(notification) {
  return {
    id: String(notification._id),
    type: notification.type,
    text: notification.text,
    read: notification.read,
    timestamp: notification.createdAt,
    meta: {
      postId: notification.meta?.postId ? String(notification.meta.postId) : null,
      chatId: notification.meta?.chatId ? String(notification.meta.chatId) : null
    },
    actor: serializeUser(notification.actor)
  };
}

function serializeChatSummary(chat, currentUserId) {
  const partner =
    (chat.participants || []).find((participant) => !idsEqual(participant._id || participant, currentUserId)) || null;
  const lastMessage = chat.messages?.[chat.messages.length - 1] || null;

  return {
    id: String(chat._id),
    partner: serializeUser(partner),
    lastMessage: lastMessage
      ? {
          id: String(lastMessage._id),
          text: lastMessage.text,
          timestamp: lastMessage.createdAt,
          sender: lastMessage.sender?.username || String(lastMessage.sender)
        }
      : null,
    updatedAt: chat.updatedAt
  };
}

function serializeChat(chat, currentUserId) {
  const partner =
    (chat.participants || []).find((participant) => !idsEqual(participant._id || participant, currentUserId)) || null;

  return {
    id: String(chat._id),
    partner: serializeUser(partner),
    messages: (chat.messages || []).map((message) => ({
      id: String(message._id),
      sender: message.sender?.username || String(message.sender),
      text: message.text,
      timestamp: message.createdAt,
      own: idsEqual(message.sender?._id || message.sender, currentUserId),
      author: serializeUser(message.sender)
    }))
  };
}

module.exports = {
  serializeChat,
  serializeChatSummary,
  serializeNotification,
  serializePost,
  serializeStory,
  serializeUser
};
