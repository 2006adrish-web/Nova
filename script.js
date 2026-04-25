const APP_CONFIG = window.NOVA_CONFIG || {};
const API_BASE_URL = String(APP_CONFIG.API_BASE_URL || "http://localhost:4000/api").replace(/\/$/, "");
const SOCKET_URL = String(APP_CONFIG.SOCKET_URL || "http://localhost:4000").replace(/\/$/, "");

const DEFAULT_BIO = "New to Nova. Building my first cosmic feed.";
const DEFAULT_DISPLAY_NAME = "Nova User";
const DEFAULT_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
      <defs>
        <linearGradient id="g" x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" stop-color="#f5d0fe" />
          <stop offset="100%" stop-color="#9333ea" />
        </linearGradient>
      </defs>
      <rect width="240" height="240" rx="120" fill="url(#g)" />
      <circle cx="120" cy="90" r="42" fill="rgba(255,255,255,0.9)" />
      <path d="M54 200c16-36 49-54 66-54s50 18 66 54" fill="rgba(255,255,255,0.9)" />
    </svg>
  `);

const appState = {
  activeChatId: "",
  currentUser: null,
  socket: null,
  storyMap: new Map()
};

document.addEventListener("DOMContentLoaded", async () => {
  await initializeSession();
  handleProtectedRoutes();
  bindGlobalActions();
  initializeRealtime();
  await initializePage();
});

async function initializeSession() {
  try {
    const payload = await apiRequest("/auth/session", {
      skipUnauthorized: true
    });
    appState.currentUser = payload.user;
  } catch (error) {
    appState.currentUser = null;
  }
}

async function initializePage() {
  const page = getPageName();

  if (page === "index.html" || page === "") {
    bindAuthForm("loginForm");
    return;
  }

  if (page === "signup.html") {
    bindAuthForm("signupForm");
    return;
  }

  if (page === "home.html") {
    await Promise.all([renderStories("storyBar"), renderFeed("feedList"), renderNotificationPanel(), renderHomeWelcome()]);
    return;
  }

  if (page === "profile.html") {
    await renderProfilePage();
    return;
  }

  if (page === "upload.html") {
    bindUploadForms();
    return;
  }

  if (page === "search.html") {
    bindSearch();
    await renderSearchResults("");
    return;
  }

  if (page === "messages.html") {
    bindMessageSearch();
    await renderMessagesPage();
  }
}

function initializeRealtime() {
  if (!getCurrentUser() || !window.io || appState.socket) {
    return;
  }

  const socket = window.io(SOCKET_URL, {
    withCredentials: true,
    transports: ["websocket", "polling"]
  });

  socket.on("feed:changed", async () => {
    const page = getPageName();
    if (page === "home.html") {
      await Promise.all([renderFeed("feedList"), renderHomeWelcome()]);
    }

    if (page === "profile.html") {
      await renderProfilePage();
    }
  });

  socket.on("story:changed", async () => {
    const page = getPageName();
    if (page === "home.html") {
      await renderStories("storyBar");
    }

    if (page === "profile.html") {
      await renderProfilePage();
    }
  });

  socket.on("notification:changed", async () => {
    if (getPageName() === "home.html") {
      await renderNotificationPanel();
    }
  });

  socket.on("chat:changed", async (payload = {}) => {
    if (getPageName() === "messages.html") {
      await renderMessagesPage(payload.chatId || appState.activeChatId || null);
    }
  });

  socket.on("user:changed", async () => {
    if (getCurrentUser()) {
      await initializeSession();
    }

    const page = getPageName();

    if (page === "home.html") {
      await Promise.all([renderFeed("feedList"), renderHomeWelcome()]);
    }

    if (page === "profile.html") {
      await renderProfilePage();
    }

    if (page === "search.html") {
      await renderSearchResults(document.getElementById("searchInput")?.value.trim() || "");
    }

    if (page === "messages.html") {
      await renderMessagesPage(appState.activeChatId || null);
    }
  });

  socket.on("connect_error", (error) => {
    console.error("Nova realtime connection failed:", error.message);
  });

  appState.socket = socket;
}

function disconnectRealtime() {
  if (appState.socket) {
    appState.socket.disconnect();
    appState.socket = null;
  }
}

function getPageName() {
  return window.location.pathname.split("/").pop() || "index.html";
}

function isPublicPage() {
  return ["index.html", "signup.html", ""].includes(getPageName());
}

function handleProtectedRoutes() {
  const currentPage = getPageName();
  const currentUser = getCurrentUser();

  if (!currentUser && !isPublicPage()) {
    window.location.href = "index.html";
    return;
  }

  if (currentUser && ["index.html", "signup.html", ""].includes(currentPage)) {
    window.location.href = "home.html";
  }
}

function bindGlobalActions() {
  document.querySelectorAll('[data-action="logout"]').forEach((button) => {
    button.addEventListener("click", async () => {
      await logout();
    });
  });
}

function bindAuthForm(formId) {
  const form = document.getElementById(formId);
  if (!form) {
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const formData = new FormData(form);
    const username = String(formData.get("username") || "").trim();
    const password = String(formData.get("password") || "").trim();
    const displayName = String(formData.get("displayName") || "").trim();
    const email = String(formData.get("email") || "").trim();

    try {
      if (form.dataset.auth === "signup") {
        if (!validateCredentials(username, password, displayName, email)) {
          return;
        }

        await signup(username, email, password, displayName);
      } else {
        if (!validateLogin(username, password)) {
          return;
        }

        await login(username, password);
      }
    } catch (error) {
      displayError(error);
    }
  });
}

function validateLogin(identifier, password) {
  if (identifier.length < 3) {
    showToast("Enter your username or email.");
    return false;
  }

  if (password.length < 8) {
    showToast("Password must be at least 8 characters long.");
    return false;
  }

  return true;
}

function validateCredentials(username, password, displayName = null, email = null) {
  if (username.length < 3) {
    showToast("Username must be at least 3 characters long.");
    return false;
  }

  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    showToast("Use only letters, numbers, and underscores in usernames.");
    return false;
  }

  if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast("Enter a valid email address.");
    return false;
  }

  if (displayName !== null && displayName.trim().length < 2) {
    showToast("Display name must be at least 2 characters long.");
    return false;
  }

  if (password.length < 8) {
    showToast("Password must be at least 8 characters long.");
    return false;
  }

  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    showToast("Password must include at least one letter and one number.");
    return false;
  }

  return true;
}

async function signup(username, email, password, displayName) {
  const payload = await apiRequest("/auth/signup", {
    method: "POST",
    body: {
      username,
      email,
      password,
      displayName
    }
  });

  appState.currentUser = payload.user;
  initializeRealtime();
  showToast("Account created successfully.");
  window.setTimeout(() => {
    window.location.href = "home.html";
  }, 400);
}

async function login(identifier, password) {
  const payload = await apiRequest("/auth/login", {
    method: "POST",
    body: {
      identifier,
      password
    }
  });

  appState.currentUser = payload.user;
  initializeRealtime();
  showToast("Login successful.");
  window.setTimeout(() => {
    window.location.href = "home.html";
  }, 400);
}

async function logout() {
  try {
    await apiRequest("/auth/logout", {
      method: "POST",
      skipUnauthorized: true
    });
  } catch (error) {
    console.error("Logout failed:", error.message);
  }

  appState.currentUser = null;
  disconnectRealtime();
  window.location.href = "index.html";
}

async function renderHomeWelcome() {
  const target = document.getElementById("homeWelcome");
  const currentUser = getCurrentUserProfile();

  if (!target || !currentUser) {
    return;
  }

  target.innerHTML = `
    <div class="profile-inline">
      <img class="mini-avatar" src="${escapeAttribute(currentUser.avatar || DEFAULT_AVATAR)}" alt="${escapeAttribute(currentUser.username)} avatar" />
      <div>
        <h2>${escapeHtml(currentUser.displayName || DEFAULT_DISPLAY_NAME)}</h2>
        <p class="meta-text">@${escapeHtml(currentUser.username)}</p>
      </div>
    </div>
    <p class="hero-copy">Share updates, check notifications, and jump straight into the latest stories.</p>
  `;
}

function bindUploadForms() {
  const postForm = document.getElementById("postUploadForm");
  const storyForm = document.getElementById("storyUploadForm");
  const postInput = postForm?.querySelector('input[name="media"]');
  const storyInput = storyForm?.querySelector('input[name="storyMedia"]');

  if (postInput) {
    postInput.addEventListener("change", async () => {
      await renderFilePreview(postInput, "postPreview");
    });
  }

  if (storyInput) {
    storyInput.addEventListener("change", async () => {
      await renderFilePreview(storyInput, "storyPreview");
    });
  }

  if (postForm) {
    postForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const file = postInput?.files?.[0];
      const captionInput = postForm.querySelector('textarea[name="caption"]');

      if (!file) {
        showToast("Please select an image or video for your post.");
        return;
      }

      const formData = new FormData();
      formData.append("media", file);
      formData.append("caption", captionInput?.value.trim() || "");

      try {
        await apiRequest("/posts", {
          method: "POST",
          body: formData,
          isFormData: true
        });

        postForm.reset();
        clearPreview("postPreview");
        showToast("Post published to your feed.");
        window.setTimeout(() => {
          window.location.href = "home.html";
        }, 400);
      } catch (error) {
        displayError(error);
      }
    });
  }

  if (storyForm) {
    storyForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const file = storyInput?.files?.[0];
      if (!file) {
        showToast("Please select an image or video for your story.");
        return;
      }

      const formData = new FormData();
      formData.append("storyMedia", file);

      try {
        await apiRequest("/stories", {
          method: "POST",
          body: formData,
          isFormData: true
        });

        storyForm.reset();
        clearPreview("storyPreview");
        showToast("Story published for the next 24 hours.");
        window.setTimeout(() => {
          window.location.href = "home.html";
        }, 400);
      } catch (error) {
        displayError(error);
      }
    });
  }
}

async function renderFilePreview(input, targetId) {
  const preview = document.getElementById(targetId);
  const file = input.files?.[0];

  if (!preview) {
    return;
  }

  if (!file) {
    clearPreview(targetId);
    return;
  }

  const previewUrl = URL.createObjectURL(file);
  preview.innerHTML = `
    <div class="preview-card fade-up">
      <p class="meta-text">Preview</p>
      ${
        file.type.startsWith("video")
          ? `<video class="post-media" controls src="${escapeAttribute(previewUrl)}"></video>`
          : `<img class="post-media" src="${escapeAttribute(previewUrl)}" alt="Upload preview" />`
      }
    </div>
  `;
}

function clearPreview(targetId) {
  const preview = document.getElementById(targetId);
  if (preview) {
    preview.innerHTML = `<div class="empty-state">No media selected yet.</div>`;
  }
}

async function renderFeed(targetId, usernameFilter = null, savedOnly = false) {
  const container = document.getElementById(targetId);
  if (!container) {
    return;
  }

  try {
    const params = new URLSearchParams();
    if (usernameFilter) {
      params.set("username", usernameFilter);
    }

    if (savedOnly) {
      params.set("saved", "true");
    }

    const query = params.toString();
    const payload = await apiRequest(`/posts${query ? `?${query}` : ""}`);
    const posts = payload.posts || [];
    const emptyMessage = savedOnly
      ? "No saved posts yet. Save something from the feed to collect it here."
      : "No posts yet. Upload something to start the Nova feed.";

    if (!posts.length) {
      container.innerHTML = `<div class="empty-state">${emptyMessage}</div>`;
      return;
    }

    container.innerHTML = posts.map((post) => createPostCard(post)).join("");
    bindPostInteractions(container);
  } catch (error) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(error.message || "Unable to load posts.")}</div>`;
  }
}

function createPostCard(post) {
  const author = post.author || getFallbackUser(post.username);
  const isOwner = author.username === getCurrentUser();

  return `
    <article class="post-card glass-card fade-up">
      <div class="post-meta">
        <a class="post-author" href="profile.html?user=${encodeURIComponent(author.username)}">
          <img class="mini-avatar" src="${escapeAttribute(author.avatar)}" alt="${escapeAttribute(author.username)} avatar" />
          <div>
            <h3>${escapeHtml(author.displayName || DEFAULT_DISPLAY_NAME)}</h3>
            <p class="meta-text">@${escapeHtml(author.username)}</p>
            <p class="timestamp">${formatTimestamp(post.timestamp)}</p>
          </div>
        </a>
        ${isOwner ? `<button class="action-btn danger-btn" data-delete-post="${post.id}">Delete</button>` : ""}
      </div>

      ${renderPostMedia(post)}

      <div class="post-copy">
        <p class="post-caption">${post.caption ? escapeHtml(post.caption) : "No caption added."}</p>
      </div>

      <div class="post-actions">
        <button class="action-btn ${post.likedByCurrentUser ? "is-active" : ""}" data-like-post="${post.id}">
          Like ${post.likeCount ? `(${post.likeCount})` : ""}
        </button>
        <button class="action-btn" data-toggle-comments="${post.id}">
          Comment ${post.commentCount ? `(${post.commentCount})` : ""}
        </button>
        <button class="action-btn ${post.savedByCurrentUser ? "is-active" : ""}" data-save-post="${post.id}">
          Save
        </button>
        <button
          class="action-btn"
          data-share-post="${post.id}"
          data-share-author="${escapeAttribute(author.displayName || DEFAULT_DISPLAY_NAME)}"
          data-share-username="${escapeAttribute(author.username)}"
          data-share-caption="${escapeAttribute(post.caption || "New post")}"
        >
          Share
        </button>
      </div>

      <div id="comments-${post.id}" class="comment-box hidden">
        <div class="comment-list">
          ${renderComments(post.comments || [])}
        </div>
        <form class="comment-form" data-comment-form="${post.id}">
          <input type="text" name="comment" placeholder="Write a comment..." maxlength="220" required />
          <button type="submit" class="btn-secondary">Post</button>
        </form>
      </div>
    </article>
  `;
}

function renderPostMedia(post) {
  return post.mediaType === "video"
    ? `<video class="post-media" controls src="${escapeAttribute(post.mediaUrl)}"></video>`
    : `<img class="post-media" src="${escapeAttribute(post.mediaUrl)}" alt="Post by ${escapeAttribute(post.username)}" />`;
}

function renderComments(comments) {
  if (!comments.length) {
    return `<div class="empty-state">No comments yet. Start the conversation.</div>`;
  }

  return comments
    .map((comment) => {
      const author = comment.author || getFallbackUser(comment.username);
      return `
        <div class="comment-line">
          <strong>${escapeHtml(author.displayName || DEFAULT_DISPLAY_NAME)}</strong>
          <span class="meta-text">@${escapeHtml(author.username)}</span>
          <span>${escapeHtml(comment.text)}</span>
        </div>
      `;
    })
    .join("");
}

function bindPostInteractions(scope) {
  scope.querySelectorAll("[data-like-post]").forEach((button) => {
    button.addEventListener("click", async () => {
      await toggleLike(button.dataset.likePost);
    });
  });

  scope.querySelectorAll("[data-save-post]").forEach((button) => {
    button.addEventListener("click", async () => {
      await toggleSave(button.dataset.savePost);
    });
  });

  scope.querySelectorAll("[data-share-post]").forEach((button) => {
    button.addEventListener("click", async () => {
      await sharePost(button);
    });
  });

  scope.querySelectorAll("[data-delete-post]").forEach((button) => {
    button.addEventListener("click", async () => {
      await deletePost(button.dataset.deletePost);
    });
  });

  scope.querySelectorAll("[data-toggle-comments]").forEach((button) => {
    button.addEventListener("click", () => {
      const commentBox = document.getElementById(`comments-${button.dataset.toggleComments}`);
      if (commentBox) {
        commentBox.classList.toggle("hidden");
      }
    });
  });

  scope.querySelectorAll("[data-comment-form]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = form.querySelector('input[name="comment"]');
      const text = input.value.trim();

      if (!text) {
        showToast("Comment cannot be empty.");
        return;
      }

      await addComment(form.dataset.commentForm, text);
      form.reset();
    });
  });
}

async function toggleLike(postId) {
  try {
    await apiRequest(`/posts/${postId}/like`, {
      method: "POST"
    });
    await rerenderCurrentViews();
  } catch (error) {
    displayError(error);
  }
}

async function toggleSave(postId) {
  try {
    const payload = await apiRequest(`/posts/${postId}/save`, {
      method: "POST"
    });
    showToast(payload.saved ? "Post saved." : "Post removed from saved.");
    await rerenderCurrentViews();
  } catch (error) {
    displayError(error);
  }
}

async function addComment(postId, text) {
  try {
    await apiRequest(`/posts/${postId}/comments`, {
      method: "POST",
      body: {
        text
      }
    });
    await rerenderCurrentViews();
  } catch (error) {
    displayError(error);
  }
}

async function deletePost(postId) {
  try {
    await apiRequest(`/posts/${postId}`, {
      method: "DELETE"
    });
    showToast("Post deleted.");
    await rerenderCurrentViews();
  } catch (error) {
    displayError(error);
  }
}

async function sharePost(button) {
  const author = button.dataset.shareAuthor || DEFAULT_DISPLAY_NAME;
  const username = button.dataset.shareUsername || "nova";
  const caption = button.dataset.shareCaption || "New post";
  const shareText = `Check out ${author} (@${username}) on Nova: ${caption}`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: "Nova Post",
        text: shareText
      });
      return;
    } catch (error) {
      if (error?.name === "AbortError") {
        return;
      }
    }
  }

  if (navigator.clipboard) {
    await navigator.clipboard.writeText(shareText);
    showToast("Share text copied to clipboard.");
    return;
  }

  showToast("Sharing is not supported in this browser.");
}

async function renderStories(targetId, usernameFilter = null) {
  const container = document.getElementById(targetId);
  if (!container) {
    return;
  }

  try {
    const query = usernameFilter ? `?username=${encodeURIComponent(usernameFilter)}` : "";
    const payload = await apiRequest(`/stories${query}`);
    const stories = payload.stories || [];

    appState.storyMap = new Map(stories.map((story) => [story.id, story]));

    if (!stories.length) {
      container.innerHTML = `<div class="empty-state">No active stories right now.</div>`;
      return;
    }

    container.innerHTML = stories
      .map((story) => {
        const user = story.author || getFallbackUser(story.username);
        const isOwner = story.username === getCurrentUser();
        return `
          <div class="story-tile">
            <button class="story-item" data-story-id="${story.id}">
              <span class="story-ring">
                <img class="story-thumb" src="${escapeAttribute(user.avatar)}" alt="${escapeAttribute(user.username)} avatar" />
              </span>
              <span class="story-label">${escapeHtml(user.displayName || DEFAULT_DISPLAY_NAME)}</span>
            </button>
            ${isOwner ? `<button class="story-delete" data-delete-story="${story.id}">Delete</button>` : ""}
          </div>
        `;
      })
      .join("");

    container.querySelectorAll("[data-story-id]").forEach((button) => {
      button.addEventListener("click", () => {
        openStoryViewer(button.dataset.storyId);
      });
    });

    container.querySelectorAll("[data-delete-story]").forEach((button) => {
      button.addEventListener("click", async () => {
        await deleteStory(button.dataset.deleteStory);
      });
    });
  } catch (error) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(error.message || "Unable to load stories.")}</div>`;
  }
}

function openStoryViewer(storyId) {
  const story = appState.storyMap.get(storyId);
  const viewer = document.getElementById("storyViewer");

  if (!story || !viewer) {
    return;
  }

  const user = story.author || getFallbackUser(story.username);
  const isOwner = story.username === getCurrentUser();

  viewer.classList.remove("hidden");
  viewer.innerHTML = `
    <div class="story-viewer-content glass-card fade-up">
      <div class="row-between">
        <div class="post-author">
          <img class="mini-avatar" src="${escapeAttribute(user.avatar)}" alt="${escapeAttribute(user.username)} avatar" />
          <div>
            <h3>${escapeHtml(user.displayName || DEFAULT_DISPLAY_NAME)}</h3>
            <p class="meta-text">@${escapeHtml(user.username)}</p>
            <p class="timestamp">${formatTimestamp(story.timestamp)}</p>
          </div>
        </div>
        <div class="viewer-actions">
          ${isOwner ? `<button class="action-btn danger-btn" data-delete-story-view="${story.id}">Delete</button>` : ""}
          <button class="btn-secondary story-close" data-close-story="true">Close</button>
        </div>
      </div>
      <div class="story-viewer-media">
        ${
          story.mediaType === "video"
            ? `<video class="post-media" controls autoplay src="${escapeAttribute(story.mediaUrl)}"></video>`
            : `<img class="post-media" src="${escapeAttribute(story.mediaUrl)}" alt="Story by ${escapeAttribute(user.username)}" />`
        }
      </div>
    </div>
  `;

  viewer.querySelector("[data-delete-story-view]")?.addEventListener("click", async () => {
    await deleteStory(story.id);
    viewer.classList.add("hidden");
    viewer.innerHTML = "";
  });

  viewer.addEventListener(
    "click",
    (event) => {
      if (event.target === viewer || event.target.dataset.closeStory === "true") {
        viewer.classList.add("hidden");
        viewer.innerHTML = "";
      }
    },
    { once: true }
  );
}

async function deleteStory(storyId) {
  try {
    await apiRequest(`/stories/${storyId}`, {
      method: "DELETE"
    });
    showToast("Story deleted.");
    await rerenderCurrentViews();
  } catch (error) {
    displayError(error);
  }
}

async function renderProfilePage() {
  const currentUser = getCurrentUser();
  const requestedUser = new URLSearchParams(window.location.search).get("user") || currentUser;
  const card = document.getElementById("profileCard");
  const title = document.getElementById("profileHeading");
  const storyLabel = document.getElementById("profileStoryLabel");

  if (!requestedUser || !card || !title || !storyLabel) {
    return;
  }

  try {
    const payload = await apiRequest(`/users/${encodeURIComponent(requestedUser)}`);
    const profileUser = payload.user;
    const isCurrentUser = payload.isCurrentUser;

    title.textContent = isCurrentUser ? "Your Profile" : `${profileUser.displayName || DEFAULT_DISPLAY_NAME}`;
    storyLabel.textContent = isCurrentUser
      ? "Your active stories"
      : `Active stories from ${profileUser.displayName || DEFAULT_DISPLAY_NAME}`;

    card.innerHTML = `
      <div class="profile-summary">
        <div class="profile-avatar-wrap">
          <div class="profile-avatar-shell">
            <img class="profile-avatar" src="${escapeAttribute(profileUser.avatar)}" alt="${escapeAttribute(profileUser.username)} avatar" />
          </div>
          <div>
            <p class="eyebrow">Profile</p>
            <h2>${escapeHtml(profileUser.displayName || DEFAULT_DISPLAY_NAME)}</h2>
            <p class="meta-text">@${escapeHtml(profileUser.username)}</p>
            <p class="profile-bio">${escapeHtml(profileUser.bio || DEFAULT_BIO)}</p>
          </div>
        </div>

        <div class="profile-stats">
          <div class="stat-chip">${payload.counts.posts} Posts</div>
          <div class="stat-chip">${payload.counts.stories} Stories</div>
          ${isCurrentUser ? `<div class="stat-chip">${payload.counts.saved} Saved</div>` : ""}
        </div>
      </div>

      ${
        isCurrentUser
          ? `
            <div class="profile-edit">
              <div class="section-header">
                <h3>Edit Profile</h3>
                <p>Update your avatar, display name, and bio anytime.</p>
              </div>
              <label class="avatar-button" for="avatarInput">Change Profile Image</label>
              <input id="avatarInput" type="file" accept="image/*" class="hidden" />
              <label class="field">
                <span>Display Name</span>
                <input id="displayNameInput" type="text" value="${escapeAttribute(profileUser.displayName || DEFAULT_DISPLAY_NAME)}" maxlength="40" />
              </label>
              <label class="field">
                <span>Bio</span>
                <textarea id="bioInput" rows="4" placeholder="Write something about yourself...">${escapeHtml(profileUser.bio || "")}</textarea>
              </label>
              <button id="saveProfileBtn" class="btn-primary">Save Profile</button>
            </div>
          `
          : `
            <div class="profile-actions">
              <a class="btn-primary" href="messages.html?user=${encodeURIComponent(profileUser.username)}">Message</a>
            </div>
          `
      }
    `;

    if (isCurrentUser) {
      bindProfileEditor();
    }

    await Promise.all([renderStories("profileStories", profileUser.username), renderFeed("profilePosts", profileUser.username, false)]);

    const savedSection = document.getElementById("savedPostsSection");
    if (savedSection) {
      if (isCurrentUser) {
        savedSection.classList.remove("hidden");
        await renderFeed("savedPosts", null, true);
      } else {
        savedSection.classList.add("hidden");
      }
    }
  } catch (error) {
    displayError(error, "Profile not found.");
    window.location.href = "search.html";
  }
}

function bindProfileEditor() {
  const avatarInput = document.getElementById("avatarInput");
  const displayNameInput = document.getElementById("displayNameInput");
  const bioInput = document.getElementById("bioInput");
  const saveButton = document.getElementById("saveProfileBtn");

  if (!saveButton || !displayNameInput || !bioInput) {
    return;
  }

  saveButton.addEventListener("click", async () => {
    const displayName = displayNameInput.value.trim();

    if (displayName.length < 2) {
      showToast("Display name must be at least 2 characters long.");
      return;
    }

    const formData = new FormData();
    formData.append("displayName", displayName);
    formData.append("bio", bioInput.value.trim());

    if (avatarInput?.files?.[0]) {
      formData.append("avatar", avatarInput.files[0]);
    }

    try {
      const payload = await apiRequest("/users/me", {
        method: "PATCH",
        body: formData,
        isFormData: true
      });

      appState.currentUser = payload.user;
      showToast("Profile updated.");
      await renderProfilePage();
    } catch (error) {
      displayError(error);
    }
  });
}

function bindSearch() {
  const input = document.getElementById("searchInput");
  if (!input) {
    return;
  }

  input.addEventListener("input", async () => {
    await renderSearchResults(input.value.trim());
  });
}

async function renderSearchResults(query) {
  const resultsNode = document.getElementById("searchResults");
  if (!resultsNode) {
    return;
  }

  try {
    const payload = await apiRequest(`/users/search?q=${encodeURIComponent(query)}`);
    const users = payload.users || [];

    if (!users.length) {
      resultsNode.innerHTML = `<div class="empty-state">No users found for that search.</div>`;
      return;
    }

    resultsNode.innerHTML = users
      .map(
        (user) => `
          <div class="search-result fade-up">
            <div class="post-author">
              <img class="mini-avatar" src="${escapeAttribute(user.avatar)}" alt="${escapeAttribute(user.username)} avatar" />
              <div>
                <a href="profile.html?user=${encodeURIComponent(user.username)}">${escapeHtml(user.displayName || DEFAULT_DISPLAY_NAME)}</a>
                <p class="meta-text">@${escapeHtml(user.username)}</p>
                <p class="meta-text">${escapeHtml(user.bio || DEFAULT_BIO)}</p>
              </div>
            </div>
            <div class="result-actions">
              <a class="btn-secondary inline-link" href="profile.html?user=${encodeURIComponent(user.username)}">Open</a>
              <a class="btn-secondary inline-link" href="messages.html?user=${encodeURIComponent(user.username)}">Message</a>
            </div>
          </div>
        `
      )
      .join("");
  } catch (error) {
    resultsNode.innerHTML = `<div class="empty-state">${escapeHtml(error.message || "Unable to load search results.")}</div>`;
  }
}

async function renderNotificationPanel() {
  const node = document.getElementById("notificationList");
  const badge = document.getElementById("notificationBadge");

  if (!node || !badge) {
    return;
  }

  try {
    const payload = await apiRequest("/notifications");
    const notifications = payload.notifications || [];
    const unreadCount = payload.unreadCount || 0;

    badge.textContent = unreadCount ? `${unreadCount} new` : "All caught up";

    if (!notifications.length) {
      node.innerHTML = `<div class="empty-state">No notifications yet. Activity will appear here.</div>`;
      return;
    }

    node.innerHTML = notifications
      .slice(0, 8)
      .map(
        (notification) => `
          <div class="notification-item ${notification.read ? "" : "is-unread"}">
            <p>${escapeHtml(notification.text)}</p>
            <p class="timestamp">${formatTimestamp(notification.timestamp)}</p>
          </div>
        `
      )
      .join("");

    if (unreadCount) {
      await markNotificationsAsRead();
      badge.textContent = "All caught up";
      node.querySelectorAll(".notification-item").forEach((item) => {
        item.classList.remove("is-unread");
      });
    }
  } catch (error) {
    node.innerHTML = `<div class="empty-state">${escapeHtml(error.message || "Unable to load notifications.")}</div>`;
  }
}

async function markNotificationsAsRead() {
  try {
    await apiRequest("/notifications/read", {
      method: "POST"
    });
  } catch (error) {
    console.error("Failed to mark notifications as read:", error.message);
  }
}

function bindMessageSearch() {
  const input = document.getElementById("messageSearchInput");
  if (!input) {
    return;
  }

  input.addEventListener("input", async () => {
    await renderChatStarterResults(input.value.trim());
  });
}

async function renderMessagesPage(preferredChatId = null) {
  await renderRecentChats();
  await renderChatStarterResults(document.getElementById("messageSearchInput")?.value.trim() || "");
  await openRequestedChat(preferredChatId);
}

async function renderRecentChats() {
  const node = document.getElementById("recentChats");
  if (!node) {
    return;
  }

  try {
    const payload = await apiRequest("/chats");
    const chats = payload.chats || [];
    appState.chatSummaries = chats;

    if (!chats.length) {
      node.innerHTML = `<div class="empty-state">No chats yet. Search for someone to start messaging.</div>`;
      return;
    }

    node.innerHTML = chats
      .map((chat) => {
        const partner = chat.partner || getFallbackUser("");
        const lastMessage = chat.lastMessage;
        return `
          <button class="chat-list-item ${appState.activeChatId === chat.id ? "active" : ""}" data-open-chat="${chat.id}">
            <div class="post-author">
              <img class="mini-avatar" src="${escapeAttribute(partner.avatar)}" alt="${escapeAttribute(partner.username)} avatar" />
              <div>
                <strong>${escapeHtml(partner.displayName || DEFAULT_DISPLAY_NAME)}</strong>
                <p class="meta-text">@${escapeHtml(partner.username)}</p>
                <p class="meta-text">${escapeHtml(lastMessage?.text || "No messages yet")}</p>
              </div>
            </div>
            <span class="timestamp">${lastMessage ? formatShortTime(lastMessage.timestamp) : ""}</span>
          </button>
        `;
      })
      .join("");

    node.querySelectorAll("[data-open-chat]").forEach((button) => {
      button.addEventListener("click", async () => {
        await openChatById(button.dataset.openChat);
      });
    });
  } catch (error) {
    node.innerHTML = `<div class="empty-state">${escapeHtml(error.message || "Unable to load chats.")}</div>`;
  }
}

async function renderChatStarterResults(query) {
  const node = document.getElementById("chatSearchResults");
  if (!node) {
    return;
  }

  try {
    const payload = await apiRequest(`/users/search?q=${encodeURIComponent(query)}`);
    const matches = (payload.users || [])
      .filter((user) => user.username !== getCurrentUser())
      .slice(0, 8);

    if (!matches.length) {
      node.innerHTML = `<div class="empty-state">No users found. Try another name.</div>`;
      return;
    }

    node.innerHTML = matches
      .map(
        (user) => `
          <button class="search-result chat-search-item" data-start-chat="${user.username}">
            <div class="post-author">
              <img class="mini-avatar" src="${escapeAttribute(user.avatar)}" alt="${escapeAttribute(user.username)} avatar" />
              <div>
                <strong>${escapeHtml(user.displayName || DEFAULT_DISPLAY_NAME)}</strong>
                <p class="meta-text">@${escapeHtml(user.username)}</p>
              </div>
            </div>
            <span class="btn-secondary inline-link">Chat</span>
          </button>
        `
      )
      .join("");

    node.querySelectorAll("[data-start-chat]").forEach((button) => {
      button.addEventListener("click", async () => {
        const chat = await getOrCreateChat(button.dataset.startChat);
        if (chat) {
          await renderRecentChats();
          await openChatById(chat.id);
        }
      });
    });
  } catch (error) {
    node.innerHTML = `<div class="empty-state">${escapeHtml(error.message || "Unable to search users.")}</div>`;
  }
}

async function openRequestedChat(preferredChatId = null) {
  if (preferredChatId) {
    await openChatById(preferredChatId);
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const username = params.get("user");
  const chatId = params.get("chat");

  if (username) {
    const chat = await getOrCreateChat(username);
    if (chat) {
      await openChatById(chat.id);
    }
    return;
  }

  if (chatId) {
    await openChatById(chatId);
    return;
  }

  const firstChat = appState.chatSummaries?.[0];
  if (firstChat) {
    await openChatById(firstChat.id);
  } else {
    renderEmptyChat();
  }
}

async function openChatById(chatId) {
  const thread = document.getElementById("chatThread");
  const header = document.getElementById("chatHeader");
  const form = document.getElementById("chatForm");

  if (!chatId || !thread || !header || !form) {
    return;
  }

  try {
    const payload = await apiRequest(`/chats/${chatId}`);
    const chat = payload.chat;
    const partner = chat.partner || getFallbackUser("");

    appState.activeChatId = chat.id;

    header.innerHTML = `
      <div class="post-author">
        <img class="mini-avatar" src="${escapeAttribute(partner.avatar)}" alt="${escapeAttribute(partner.username)} avatar" />
        <div>
          <h3>${escapeHtml(partner.displayName || DEFAULT_DISPLAY_NAME)}</h3>
          <p class="meta-text">@${escapeHtml(partner.username)}</p>
        </div>
      </div>
    `;

    thread.innerHTML = chat.messages.length
      ? chat.messages
          .map((message) => {
            const sender = message.author || getFallbackUser(message.sender);
            return `
              <div class="message-row ${message.own ? "own" : ""}">
                <div class="message-bubble ${message.own ? "own" : ""}">
                  <strong>${escapeHtml(sender.displayName || DEFAULT_DISPLAY_NAME)}</strong>
                  <p>${escapeHtml(message.text)}</p>
                  <span class="timestamp">${formatTimestamp(message.timestamp)}</span>
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="empty-state">No messages yet. Send the first one.</div>`;

    form.dataset.chatId = chat.id;
    thread.dataset.activeChatId = chat.id;
    thread.scrollTop = thread.scrollHeight;
    bindChatForm();
    await renderRecentChats();
  } catch (error) {
    displayError(error);
    renderEmptyChat();
  }
}

function renderEmptyChat() {
  const header = document.getElementById("chatHeader");
  const thread = document.getElementById("chatThread");
  const form = document.getElementById("chatForm");

  appState.activeChatId = "";

  if (header) {
    header.innerHTML = `<div><h3>Select a chat</h3><p class="meta-text">Search for a user to begin messaging.</p></div>`;
  }

  if (thread) {
    thread.innerHTML = `<div class="empty-state">Your messages will appear here.</div>`;
    thread.dataset.activeChatId = "";
  }

  if (form) {
    form.dataset.chatId = "";
  }
}

function bindChatForm() {
  const form = document.getElementById("chatForm");
  if (!form || form.dataset.bound === "true") {
    return;
  }

  form.dataset.bound = "true";
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const chatId = form.dataset.chatId;
    const input = form.querySelector('input[name="message"]');
    const text = input.value.trim();

    if (!chatId) {
      showToast("Pick a chat before sending a message.");
      return;
    }

    if (!text) {
      showToast("Message cannot be empty.");
      return;
    }

    await sendMessage(chatId, text);
    input.value = "";
  });
}

async function sendMessage(chatId, text) {
  try {
    await apiRequest(`/chats/${chatId}/messages`, {
      method: "POST",
      body: {
        text
      }
    });

    await openChatById(chatId);
  } catch (error) {
    displayError(error);
  }
}

async function getOrCreateChat(username) {
  try {
    const payload = await apiRequest("/chats", {
      method: "POST",
      body: {
        username
      }
    });

    return payload.chat || null;
  } catch (error) {
    displayError(error);
    return null;
  }
}

async function rerenderCurrentViews() {
  const page = getPageName();

  if (page === "home.html") {
    await Promise.all([renderStories("storyBar"), renderFeed("feedList"), renderNotificationPanel(), renderHomeWelcome()]);
  }

  if (page === "profile.html") {
    await renderProfilePage();
  }

  if (page === "search.html") {
    await renderSearchResults(document.getElementById("searchInput")?.value.trim() || "");
  }

  if (page === "messages.html") {
    await renderMessagesPage(appState.activeChatId || null);
  }
}

function getCurrentUser() {
  return appState.currentUser?.username || "";
}

function getCurrentUserProfile() {
  return appState.currentUser;
}

function getFallbackUser(username) {
  return {
    username: username || "unknown",
    displayName: username || DEFAULT_DISPLAY_NAME,
    bio: DEFAULT_BIO,
    avatar: DEFAULT_AVATAR,
    createdAt: Date.now()
  };
}

async function apiRequest(path, options = {}) {
  const {
    method = "GET",
    body = null,
    isFormData = false,
    skipUnauthorized = false
  } = options;
  const headers = {};
  const requestConfig = {
    method,
    credentials: "include",
    headers
  };

  if (body instanceof FormData || isFormData) {
    requestConfig.body = body;
  } else if (body !== null) {
    headers["Content-Type"] = "application/json";
    requestConfig.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, requestConfig);
  let payload = null;

  try {
    payload = await response.json();
  } catch (error) {
    payload = null;
  }

  if (response.status === 401 && !skipUnauthorized) {
    appState.currentUser = null;
    disconnectRealtime();

    if (!isPublicPage()) {
      window.location.href = "index.html";
    }

    throw new Error(payload?.message || "Your session expired. Please log in again.");
  }

  if (!response.ok) {
    throw new Error(payload?.message || "Nova could not complete that request.");
  }

  return payload || {};
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function formatShortTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

function displayError(error, fallback = "Something went wrong.") {
  console.error(error);
  showToast(error?.message || fallback);
}

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) {
    return;
  }

  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timeoutId);
  showToast.timeoutId = window.setTimeout(() => {
    toast.classList.remove("show");
  }, 2800);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}
