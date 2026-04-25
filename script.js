const STORAGE_KEYS = {
  users: "novaUsers",
  currentUser: "novaCurrentUser",
  posts: "novaPosts",
  stories: "novaStories",
  chats: "novaChats",
  notifications: "novaNotifications"
};

const DEFAULT_BIO = "New to Nova. Building my first cosmic feed.";
const DEFAULT_DISPLAY_NAME = "Nova User";
const STORY_TTL = 24 * 60 * 60 * 1000;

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

document.addEventListener("DOMContentLoaded", async () => {
  await migrateLegacyData();
  purgeExpiredStories();
  handleProtectedRoutes();
  bindGlobalActions();
  await initializePage();
});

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
    renderStories("storyBar");
    renderFeed("feedList");
    renderNotificationPanel();
    renderHomeWelcome();
    return;
  }

  if (page === "profile.html") {
    renderProfilePage();
    return;
  }

  if (page === "upload.html") {
    bindUploadForms();
    return;
  }

  if (page === "search.html") {
    renderSearchResults("");
    bindSearch();
    return;
  }

  if (page === "messages.html") {
    bindMessageSearch();
    renderMessagesPage();
  }
}

function getPageName() {
  return window.location.pathname.split("/").pop() || "index.html";
}

function handleProtectedRoutes() {
  const publicPages = ["index.html", "signup.html", ""];
  const currentPage = getPageName();
  const currentUser = getCurrentUser();

  if (!currentUser && !publicPages.includes(currentPage)) {
    window.location.href = "index.html";
    return;
  }

  if (currentUser && publicPages.includes(currentPage)) {
    window.location.href = "home.html";
  }
}

function bindGlobalActions() {
  document.querySelectorAll('[data-action="logout"]').forEach((button) => {
    button.addEventListener("click", logout);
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

    if (!validateCredentials(username, password, form.dataset.auth === "signup" ? displayName : null)) {
      return;
    }

    if (form.dataset.auth === "signup") {
      await signup(username, password, displayName);
    } else {
      await login(username, password);
    }
  });
}

function validateCredentials(username, password, displayName = null) {
  if (username.length < 3) {
    showToast("Username must be at least 3 characters long.");
    return false;
  }

  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    showToast("Use only letters, numbers, and underscores in usernames.");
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

async function signup(username, password, displayName) {
  const users = getUsers();
  const usernameTaken = users.some((user) => user.username.toLowerCase() === username.toLowerCase());

  if (usernameTaken) {
    showToast("That username already exists. Please choose another.");
    return;
  }

  users.push({
    username,
    passwordHash: await hashText(password),
    displayName: displayName.trim(),
    bio: DEFAULT_BIO,
    avatar: DEFAULT_AVATAR,
    createdAt: Date.now()
  });

  saveUsers(users);
  setCurrentUser(username);
  showToast("Account created successfully.");
  window.setTimeout(() => {
    window.location.href = "home.html";
  }, 400);
}

async function login(username, password) {
  const users = getUsers();
  const user = users.find((entry) => entry.username.toLowerCase() === username.toLowerCase());

  if (!user) {
    showToast("No account found with that username.");
    return;
  }

  const hash = await hashText(password);
  if (user.passwordHash !== hash) {
    showToast("Incorrect password. Please try again.");
    return;
  }

  setCurrentUser(user.username);
  showToast("Login successful.");
  window.setTimeout(() => {
    window.location.href = "home.html";
  }, 400);
}

function logout() {
  localStorage.removeItem(STORAGE_KEYS.currentUser);
  window.location.href = "index.html";
}

function renderHomeWelcome() {
  const target = document.getElementById("homeWelcome");
  const currentUser = getSafeUser(getCurrentUser());
  if (!target || !currentUser) {
    return;
  }

  target.innerHTML = `
    <div class="profile-inline">
      <img class="mini-avatar" src="${escapeAttribute(currentUser.avatar)}" alt="${escapeAttribute(currentUser.username)} avatar" />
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

      const captionInput = postForm.querySelector('textarea[name="caption"]');
      const file = postInput.files[0];

      if (!file) {
        showToast("Please select an image or video for your post.");
        return;
      }

      const mediaData = await readFileAsDataUrl(file);
      const posts = getPosts();
      posts.unshift({
        id: createId(),
        username: getCurrentUser(),
        caption: captionInput.value.trim(),
        mediaData,
        mediaType: file.type.startsWith("video") ? "video" : "image",
        timestamp: Date.now(),
        likes: [],
        comments: [],
        savedBy: []
      });

      savePosts(posts);
      postForm.reset();
      clearPreview("postPreview");
      showToast("Post published to your feed.");
      window.setTimeout(() => {
        window.location.href = "home.html";
      }, 400);
    });
  }

  if (storyForm) {
    storyForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const file = storyInput.files[0];
      if (!file) {
        showToast("Please select an image or video for your story.");
        return;
      }

      const mediaData = await readFileAsDataUrl(file);
      const stories = getStories();
      stories.unshift({
        id: createId(),
        username: getCurrentUser(),
        mediaData,
        mediaType: file.type.startsWith("video") ? "video" : "image",
        timestamp: Date.now()
      });

      saveStories(stories);
      storyForm.reset();
      clearPreview("storyPreview");
      showToast("Story published for the next 24 hours.");
      window.setTimeout(() => {
        window.location.href = "home.html";
      }, 400);
    });
  }
}

async function renderFilePreview(input, targetId) {
  const preview = document.getElementById(targetId);
  const file = input.files[0];

  if (!preview) {
    return;
  }

  if (!file) {
    clearPreview(targetId);
    return;
  }

  const mediaData = await readFileAsDataUrl(file);
  preview.innerHTML = `
    <div class="preview-card fade-up">
      <p class="meta-text">Preview</p>
      ${
        file.type.startsWith("video")
          ? `<video class="post-media" controls src="${escapeAttribute(mediaData)}"></video>`
          : `<img class="post-media" src="${escapeAttribute(mediaData)}" alt="Upload preview" />`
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

function renderFeed(targetId, usernameFilter = null, savedOnly = false) {
  const container = document.getElementById(targetId);
  if (!container) {
    return;
  }

  const currentUser = getCurrentUser();
  const posts = getPosts()
    .filter((post) => (usernameFilter ? post.username === usernameFilter : true))
    .filter((post) => (savedOnly ? post.savedBy.includes(currentUser) : true))
    .sort((a, b) => b.timestamp - a.timestamp);

  const emptyMessage = savedOnly
    ? "No saved posts yet. Save something from the feed to collect it here."
    : "No posts yet. Upload something to start the Nova feed.";

  if (!posts.length) {
    container.innerHTML = `<div class="empty-state">${emptyMessage}</div>`;
    return;
  }

  container.innerHTML = posts.map((post) => createPostCard(post)).join("");
  bindPostInteractions(container);
}

function createPostCard(post) {
  const author = getSafeUser(post.username);
  const currentUser = getCurrentUser();
  const liked = post.likes.includes(currentUser);
  const saved = post.savedBy.includes(currentUser);
  const isOwner = post.username === currentUser;

  return `
    <article class="post-card glass-card fade-up">
      <div class="post-meta">
        <a class="post-author" href="profile.html?user=${encodeURIComponent(post.username)}">
          <img class="mini-avatar" src="${escapeAttribute(author.avatar)}" alt="${escapeAttribute(post.username)} avatar" />
          <div>
            <h3>${escapeHtml(author.displayName || DEFAULT_DISPLAY_NAME)}</h3>
            <p class="meta-text">@${escapeHtml(post.username)}</p>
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
        <button class="action-btn ${liked ? "is-active" : ""}" data-like-post="${post.id}">
          Like ${post.likes.length ? `(${post.likes.length})` : ""}
        </button>
        <button class="action-btn" data-toggle-comments="${post.id}">
          Comment ${post.comments.length ? `(${post.comments.length})` : ""}
        </button>
        <button class="action-btn ${saved ? "is-active" : ""}" data-save-post="${post.id}">Save</button>
        <button class="action-btn" data-share-post="${post.id}">Share</button>
      </div>

      <div id="comments-${post.id}" class="comment-box hidden">
        <div class="comment-list">
          ${renderComments(post.comments)}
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
    ? `<video class="post-media" controls src="${escapeAttribute(post.mediaData)}"></video>`
    : `<img class="post-media" src="${escapeAttribute(post.mediaData)}" alt="Post by ${escapeAttribute(post.username)}" />`;
}

function renderComments(comments) {
  if (!comments.length) {
    return `<div class="empty-state">No comments yet. Start the conversation.</div>`;
  }

  return comments
    .map((comment) => {
      const author = getSafeUser(comment.username);
      return `
        <div class="comment-line">
          <strong>${escapeHtml(author.displayName || DEFAULT_DISPLAY_NAME)}</strong>
          <span class="meta-text">@${escapeHtml(comment.username)}</span>
          <span>${escapeHtml(comment.text)}</span>
        </div>
      `;
    })
    .join("");
}

function bindPostInteractions(scope) {
  scope.querySelectorAll("[data-like-post]").forEach((button) => {
    button.addEventListener("click", () => toggleLike(button.dataset.likePost));
  });

  scope.querySelectorAll("[data-save-post]").forEach((button) => {
    button.addEventListener("click", () => toggleSave(button.dataset.savePost));
  });

  scope.querySelectorAll("[data-share-post]").forEach((button) => {
    button.addEventListener("click", () => sharePost(button.dataset.sharePost));
  });

  scope.querySelectorAll("[data-delete-post]").forEach((button) => {
    button.addEventListener("click", () => deletePost(button.dataset.deletePost));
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
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = form.querySelector('input[name="comment"]');
      const text = input.value.trim();

      if (!text) {
        showToast("Comment cannot be empty.");
        return;
      }

      addComment(form.dataset.commentForm, text);
      form.reset();
    });
  });
}

function toggleLike(postId) {
  const posts = getPosts();
  const post = posts.find((entry) => entry.id === postId);
  const currentUser = getCurrentUser();

  if (!post) {
    return;
  }

  const isLiking = !post.likes.includes(currentUser);
  post.likes = isLiking
    ? [...post.likes, currentUser]
    : post.likes.filter((username) => username !== currentUser);

  savePosts(posts);

  if (isLiking && post.username !== currentUser) {
    createNotification(post.username, "like", `${getDisplayName(currentUser)} liked your post.`, {
      actor: currentUser,
      postId
    });
  }

  rerenderCurrentViews(post.username);
}

function toggleSave(postId) {
  const posts = getPosts();
  const post = posts.find((entry) => entry.id === postId);
  const currentUser = getCurrentUser();

  if (!post) {
    return;
  }

  post.savedBy = post.savedBy.includes(currentUser)
    ? post.savedBy.filter((username) => username !== currentUser)
    : [...post.savedBy, currentUser];

  savePosts(posts);
  showToast(post.savedBy.includes(currentUser) ? "Post saved." : "Post removed from saved.");
  rerenderCurrentViews(post.username);
}

function addComment(postId, text) {
  const posts = getPosts();
  const post = posts.find((entry) => entry.id === postId);
  const currentUser = getCurrentUser();

  if (!post) {
    return;
  }

  post.comments.push({
    id: createId(),
    username: currentUser,
    text,
    timestamp: Date.now()
  });

  savePosts(posts);

  if (post.username !== currentUser) {
    createNotification(post.username, "comment", `${getDisplayName(currentUser)} commented on your post.`, {
      actor: currentUser,
      postId
    });
  }

  rerenderCurrentViews(post.username);
}

function deletePost(postId) {
  const posts = getPosts();
  const post = posts.find((entry) => entry.id === postId);

  if (!post || post.username !== getCurrentUser()) {
    showToast("Only the owner can delete this post.");
    return;
  }

  savePosts(posts.filter((entry) => entry.id !== postId));
  showToast("Post deleted.");
  rerenderCurrentViews(post.username);
}

async function sharePost(postId) {
  const post = getPosts().find((entry) => entry.id === postId);
  if (!post) {
    return;
  }

  const author = getSafeUser(post.username);
  const shareText = `Check out ${author.displayName || DEFAULT_DISPLAY_NAME} (@${post.username}) on Nova: ${post.caption || "New post"}`;

  if (navigator.share) {
    try {
      await navigator.share({ title: "Nova Post", text: shareText });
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

function renderStories(targetId, usernameFilter = null) {
  const container = document.getElementById(targetId);
  if (!container) {
    return;
  }

  const stories = getStories()
    .filter((story) => (usernameFilter ? story.username === usernameFilter : true))
    .sort((a, b) => b.timestamp - a.timestamp);

  if (!stories.length) {
    container.innerHTML = `<div class="empty-state">No active stories right now.</div>`;
    return;
  }

  container.innerHTML = stories
    .map((story) => {
      const user = getSafeUser(story.username);
      const isOwner = story.username === getCurrentUser();
      return `
        <div class="story-tile">
          <button class="story-item" data-story-id="${story.id}">
            <span class="story-ring">
              <img class="story-thumb" src="${escapeAttribute(user.avatar)}" alt="${escapeAttribute(story.username)} avatar" />
            </span>
            <span class="story-label">${escapeHtml(user.displayName || DEFAULT_DISPLAY_NAME)}</span>
          </button>
          ${isOwner ? `<button class="story-delete" data-delete-story="${story.id}">Delete</button>` : ""}
        </div>
      `;
    })
    .join("");

  container.querySelectorAll("[data-story-id]").forEach((button) => {
    button.addEventListener("click", () => openStoryViewer(button.dataset.storyId));
  });

  container.querySelectorAll("[data-delete-story]").forEach((button) => {
    button.addEventListener("click", () => deleteStory(button.dataset.deleteStory));
  });
}

function openStoryViewer(storyId) {
  const story = getStories().find((entry) => entry.id === storyId);
  const viewer = document.getElementById("storyViewer");

  if (!story || !viewer) {
    return;
  }

  const user = getSafeUser(story.username);
  const isOwner = story.username === getCurrentUser();

  viewer.classList.remove("hidden");
  viewer.innerHTML = `
    <div class="story-viewer-content glass-card fade-up">
      <div class="row-between">
        <div class="post-author">
          <img class="mini-avatar" src="${escapeAttribute(user.avatar)}" alt="${escapeAttribute(story.username)} avatar" />
          <div>
            <h3>${escapeHtml(user.displayName || DEFAULT_DISPLAY_NAME)}</h3>
            <p class="meta-text">@${escapeHtml(story.username)}</p>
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
            ? `<video class="post-media" controls autoplay src="${escapeAttribute(story.mediaData)}"></video>`
            : `<img class="post-media" src="${escapeAttribute(story.mediaData)}" alt="Story by ${escapeAttribute(story.username)}" />`
        }
      </div>
    </div>
  `;

  viewer.querySelector("[data-delete-story-view]")?.addEventListener("click", () => {
    deleteStory(story.id);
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

function deleteStory(storyId) {
  const stories = getStories();
  const story = stories.find((entry) => entry.id === storyId);

  if (!story || story.username !== getCurrentUser()) {
    showToast("Only the owner can delete this story.");
    return;
  }

  saveStories(stories.filter((entry) => entry.id !== storyId));
  showToast("Story deleted.");
  rerenderCurrentViews(story.username);
}

function renderProfilePage() {
  const currentUser = getCurrentUser();
  const requestedUser = new URLSearchParams(window.location.search).get("user") || currentUser;
  const profileUser = findUserByUsername(requestedUser);
  const isCurrentUser = requestedUser === currentUser;
  const card = document.getElementById("profileCard");
  const title = document.getElementById("profileHeading");

  if (!profileUser || !card || !title) {
    showToast("Profile not found.");
    window.location.href = "search.html";
    return;
  }

  const userPosts = getPosts().filter((post) => post.username === profileUser.username);
  const userStories = getStories().filter((story) => story.username === profileUser.username);
  const savedPosts = getPosts().filter((post) => post.savedBy.includes(profileUser.username));

  title.textContent = isCurrentUser ? "Your Profile" : `${profileUser.displayName || DEFAULT_DISPLAY_NAME}`;
  document.getElementById("profileStoryLabel").textContent = isCurrentUser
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
        <div class="stat-chip">${userPosts.length} Posts</div>
        <div class="stat-chip">${userStories.length} Stories</div>
        ${isCurrentUser ? `<div class="stat-chip">${savedPosts.length} Saved</div>` : ""}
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
    bindProfileEditor(profileUser.username);
  }

  renderStories("profileStories", profileUser.username);
  renderFeed("profilePosts", profileUser.username, false);

  const savedSection = document.getElementById("savedPostsSection");
  if (savedSection) {
    if (isCurrentUser) {
      savedSection.classList.remove("hidden");
      renderFeed("savedPosts", null, true);
    } else {
      savedSection.classList.add("hidden");
    }
  }
}

function bindProfileEditor(username) {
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

    const users = getUsers();
    const user = users.find((entry) => entry.username === username);

    if (!user) {
      return;
    }

    user.displayName = displayName;
    user.bio = bioInput.value.trim() || DEFAULT_BIO;

    if (avatarInput.files[0]) {
      user.avatar = await readFileAsDataUrl(avatarInput.files[0]);
    }

    saveUsers(users);
    showToast("Profile updated.");
    renderProfilePage();
  });
}

function bindSearch() {
  const input = document.getElementById("searchInput");
  if (!input) {
    return;
  }

  input.addEventListener("input", () => {
    renderSearchResults(input.value.trim());
  });
}

function renderSearchResults(query) {
  const resultsNode = document.getElementById("searchResults");
  if (!resultsNode) {
    return;
  }

  const users = getUsers();
  const normalized = query.toLowerCase();
  const matches = users.filter((user) => {
    if (!normalized) {
      return true;
    }

    return user.username.toLowerCase().includes(normalized) || (user.displayName || "").toLowerCase().includes(normalized);
  });

  if (!users.length) {
    resultsNode.innerHTML = `<div class="empty-state">No users exist yet. Create an account to get started.</div>`;
    return;
  }

  if (!matches.length) {
    resultsNode.innerHTML = `<div class="empty-state">No users found for that search.</div>`;
    return;
  }

  resultsNode.innerHTML = matches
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
}

function renderNotificationPanel() {
  const node = document.getElementById("notificationList");
  const badge = document.getElementById("notificationBadge");
  const notifications = getNotificationsForUser(getCurrentUser()).sort((a, b) => b.timestamp - a.timestamp);
  const unreadCount = notifications.filter((entry) => !entry.read).length;

  if (badge) {
    badge.textContent = unreadCount ? `${unreadCount} new` : "All caught up";
  }

  if (!node) {
    return;
  }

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

  markNotificationsAsRead();
}

function createNotification(targetUsername, type, text, meta = {}) {
  const notifications = getNotifications();
  notifications.unshift({
    id: createId(),
    targetUsername,
    type,
    text,
    meta,
    read: false,
    timestamp: Date.now()
  });
  saveNotifications(notifications);
}

function markNotificationsAsRead() {
  const currentUser = getCurrentUser();
  const notifications = getNotifications();
  let changed = false;

  notifications.forEach((entry) => {
    if (entry.targetUsername === currentUser && !entry.read) {
      entry.read = true;
      changed = true;
    }
  });

  if (changed) {
    saveNotifications(notifications);
  }
}

function bindMessageSearch() {
  const input = document.getElementById("messageSearchInput");
  if (!input) {
    return;
  }

  input.addEventListener("input", () => {
    renderChatStarterResults(input.value.trim());
  });
}

function renderMessagesPage() {
  renderRecentChats();
  renderChatStarterResults("");
  openRequestedChat();
}

function renderRecentChats() {
  const currentUser = getCurrentUser();
  const node = document.getElementById("recentChats");
  if (!node) {
    return;
  }

  const chats = getChatsForUser(currentUser)
    .sort((a, b) => getLastMessageTimestamp(b) - getLastMessageTimestamp(a));

  if (!chats.length) {
    node.innerHTML = `<div class="empty-state">No chats yet. Search for someone to start messaging.</div>`;
    return;
  }

  node.innerHTML = chats
    .map((chat) => {
      const partner = getChatPartner(chat, currentUser);
      const lastMessage = chat.messages[chat.messages.length - 1];
      return `
        <button class="chat-list-item ${isActiveChat(chat.id) ? "active" : ""}" data-open-chat="${chat.id}">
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
    button.addEventListener("click", () => openChatById(button.dataset.openChat));
  });
}

function renderChatStarterResults(query) {
  const node = document.getElementById("chatSearchResults");
  if (!node) {
    return;
  }

  const currentUser = getCurrentUser();
  const normalized = query.toLowerCase();
  const matches = getUsers()
    .filter((user) => user.username !== currentUser)
    .filter((user) => {
      if (!normalized) {
        return true;
      }

      return user.username.toLowerCase().includes(normalized) || (user.displayName || "").toLowerCase().includes(normalized);
    })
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
    button.addEventListener("click", () => {
      const chat = getOrCreateChat(getCurrentUser(), button.dataset.startChat);
      renderRecentChats();
      openChatById(chat.id);
    });
  });
}

function openRequestedChat() {
  const params = new URLSearchParams(window.location.search);
  const username = params.get("user");
  const chatId = params.get("chat");

  if (username) {
    const chat = getOrCreateChat(getCurrentUser(), username);
    openChatById(chat.id);
    return;
  }

  if (chatId) {
    openChatById(chatId);
    return;
  }

  const firstChat = getChatsForUser(getCurrentUser())
    .sort((a, b) => getLastMessageTimestamp(b) - getLastMessageTimestamp(a))[0];

  if (firstChat) {
    openChatById(firstChat.id);
  } else {
    renderEmptyChat();
  }
}

function openChatById(chatId) {
  const chat = getChats().find((entry) => entry.id === chatId);
  const currentUser = getCurrentUser();
  const thread = document.getElementById("chatThread");
  const header = document.getElementById("chatHeader");
  const form = document.getElementById("chatForm");

  if (!chat || !thread || !header || !form) {
    return;
  }

  const partner = getChatPartner(chat, currentUser);
  setActiveChatId(chat.id);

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
          const sender = getSafeUser(message.sender);
          const own = message.sender === currentUser;
          return `
            <div class="message-row ${own ? "own" : ""}">
              <div class="message-bubble ${own ? "own" : ""}">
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
  thread.scrollTop = thread.scrollHeight;
  bindChatForm();
  renderRecentChats();
}

function renderEmptyChat() {
  const header = document.getElementById("chatHeader");
  const thread = document.getElementById("chatThread");
  const form = document.getElementById("chatForm");

  if (header) {
    header.innerHTML = `<div><h3>Select a chat</h3><p class="meta-text">Search for a user to begin messaging.</p></div>`;
  }

  if (thread) {
    thread.innerHTML = `<div class="empty-state">Your messages will appear here.</div>`;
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
  form.addEventListener("submit", (event) => {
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

    sendMessage(chatId, text);
    input.value = "";
  });
}

function sendMessage(chatId, text) {
  const chats = getChats();
  const chat = chats.find((entry) => entry.id === chatId);
  const currentUser = getCurrentUser();

  if (!chat) {
    return;
  }

  const recipient = chat.participants.find((username) => username !== currentUser);
  chat.messages.push({
    id: createId(),
    sender: currentUser,
    text,
    timestamp: Date.now()
  });

  saveChats(chats);

  if (recipient) {
    createNotification(recipient, "message", `${getDisplayName(currentUser)} sent you a new message.`, {
      actor: currentUser,
      chatId
    });
  }

  openChatById(chatId);
}

function getOrCreateChat(userA, userB) {
  const chats = getChats();
  let chat = chats.find((entry) => hasSameParticipants(entry.participants, [userA, userB]));

  if (!chat) {
    chat = {
      id: createId(),
      participants: [userA, userB].sort(),
      messages: []
    };
    chats.push(chat);
    saveChats(chats);
  }

  return chat;
}

function renderEmptyStateIfMissing(id, message) {
  const node = document.getElementById(id);
  if (node && !node.innerHTML.trim()) {
    node.innerHTML = `<div class="empty-state">${message}</div>`;
  }
}

function purgeExpiredStories() {
  const now = Date.now();
  const activeStories = getStories().filter((story) => now - story.timestamp < STORY_TTL);
  saveStories(activeStories);
}

function rerenderCurrentViews(profileUsername) {
  const page = getPageName();

  if (page === "home.html") {
    renderStories("storyBar");
    renderFeed("feedList");
    renderNotificationPanel();
  }

  if (page === "profile.html") {
    renderProfilePage();
  }

  if (page === "search.html") {
    renderSearchResults(document.getElementById("searchInput")?.value.trim() || "");
  }

  if (page === "messages.html") {
    renderMessagesPage();
  }

  if (profileUsername && page !== "profile.html") {
    renderEmptyStateIfMissing("profilePosts", "No posts found.");
  }
}

function getUsers() {
  return parseStoredArray(STORAGE_KEYS.users).map(normalizeUser);
}

function saveUsers(users) {
  localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
}

function getPosts() {
  return parseStoredArray(STORAGE_KEYS.posts).map((post) => ({
    ...post,
    likes: Array.isArray(post.likes) ? post.likes : [],
    comments: Array.isArray(post.comments) ? post.comments : [],
    savedBy: Array.isArray(post.savedBy) ? post.savedBy : []
  }));
}

function savePosts(posts) {
  localStorage.setItem(STORAGE_KEYS.posts, JSON.stringify(posts));
}

function getStories() {
  return parseStoredArray(STORAGE_KEYS.stories);
}

function saveStories(stories) {
  localStorage.setItem(STORAGE_KEYS.stories, JSON.stringify(stories));
}

function getChats() {
  return parseStoredArray(STORAGE_KEYS.chats).map((chat) => ({
    ...chat,
    participants: Array.isArray(chat.participants) ? chat.participants : [],
    messages: Array.isArray(chat.messages) ? chat.messages : []
  }));
}

function saveChats(chats) {
  localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(chats));
}

function getNotifications() {
  return parseStoredArray(STORAGE_KEYS.notifications);
}

function saveNotifications(notifications) {
  localStorage.setItem(STORAGE_KEYS.notifications, JSON.stringify(notifications));
}

function getNotificationsForUser(username) {
  return getNotifications().filter((entry) => entry.targetUsername === username);
}

function parseStoredArray(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function getCurrentUser() {
  return localStorage.getItem(STORAGE_KEYS.currentUser) || "";
}

function setCurrentUser(username) {
  localStorage.setItem(STORAGE_KEYS.currentUser, username);
}

function findUserByUsername(username) {
  return getUsers().find((entry) => entry.username === username) || null;
}

function getSafeUser(username) {
  return (
    findUserByUsername(username) || {
      username: username || "unknown",
      passwordHash: "",
      displayName: username || DEFAULT_DISPLAY_NAME,
      bio: DEFAULT_BIO,
      avatar: DEFAULT_AVATAR,
      createdAt: Date.now()
    }
  );
}

function normalizeUser(user) {
  return {
    username: user.username,
    passwordHash: user.passwordHash || "",
    displayName: user.displayName || user.username || DEFAULT_DISPLAY_NAME,
    bio: user.bio || DEFAULT_BIO,
    avatar: user.avatar || DEFAULT_AVATAR,
    createdAt: user.createdAt || Date.now()
  };
}

function getDisplayName(username) {
  return getSafeUser(username).displayName || username || DEFAULT_DISPLAY_NAME;
}

function createId() {
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function hasSameParticipants(left, right) {
  const a = [...left].sort().join("|");
  const b = [...right].sort().join("|");
  return a === b;
}

function getChatsForUser(username) {
  return getChats().filter((chat) => chat.participants.includes(username));
}

function getChatPartner(chat, currentUser) {
  return getSafeUser(chat.participants.find((username) => username !== currentUser));
}

function getLastMessageTimestamp(chat) {
  return chat.messages[chat.messages.length - 1]?.timestamp || 0;
}

function setActiveChatId(chatId) {
  const thread = document.getElementById("chatThread");
  if (thread) {
    thread.dataset.activeChatId = chatId;
  }
}

function isActiveChat(chatId) {
  return document.getElementById("chatThread")?.dataset.activeChatId === chatId;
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

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function hashText(value) {
  if (!globalThis.crypto?.subtle) {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(index);
      hash |= 0;
    }
    return `fallback-${Math.abs(hash)}`;
  }

  const buffer = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function migrateLegacyData() {
  const users = parseStoredArray(STORAGE_KEYS.users);
  let changedUsers = false;

  users.forEach((user) => {
    if (user.password && !user.passwordHash) {
      changedUsers = true;
    }

    if (!user.displayName) {
      user.displayName = user.username || DEFAULT_DISPLAY_NAME;
      changedUsers = true;
    }

    if (!user.avatar) {
      user.avatar = DEFAULT_AVATAR;
      changedUsers = true;
    }

    if (!user.bio) {
      user.bio = DEFAULT_BIO;
      changedUsers = true;
    }
  });

  if (changedUsers) {
    const migratedUsers = await Promise.all(
      users.map(async (user) => {
        if (user.password && !user.passwordHash) {
          user.passwordHash = await hashText(user.password);
          delete user.password;
        }
        return user;
      })
    );
    saveUsers(migratedUsers);
  }

  const posts = getPosts();
  const normalizedPosts = posts.map((post) => ({
    ...post,
    likes: Array.isArray(post.likes) ? post.likes : [],
    comments: Array.isArray(post.comments) ? post.comments : [],
    savedBy: Array.isArray(post.savedBy) ? post.savedBy : []
  }));
  savePosts(normalizedPosts);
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
