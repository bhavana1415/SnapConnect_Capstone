const { API_BASE_URL } = window.SNAPCONNECT_CONFIG || {};
const authView = document.getElementById("authView");
const appView = document.getElementById("appView");
let mode = "login";
let currentUser = null;

function say(id, text) {
  document.getElementById(id).textContent = text || "";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

async function api(path, options = {}) {
  if (!API_BASE_URL) throw new Error("Set API_BASE_URL in frontend/config.js.");
  const headers = { ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API_BASE_URL.replace(/\/$/, "")}${path}`, {
    ...options,
    headers,
    credentials: "include"
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return result;
}

function setMode(nextMode) {
  mode = nextMode;
  document.getElementById("loginTab").classList.toggle("active", mode === "login");
  document.getElementById("registerTab").classList.toggle("active", mode === "register");
  document.getElementById("authSubmit").textContent = mode === "login" ? "Login" : "Create account";
  document.getElementById("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  say("authMessage", "");
}

document.getElementById("loginTab").addEventListener("click", () => setMode("login"));
document.getElementById("registerTab").addEventListener("click", () => setMode("register"));

async function startApp(user) {
  currentUser = user;
  authView.classList.add("hidden");
  appView.classList.remove("hidden");
  document.getElementById("logoutBtn").classList.remove("hidden");
  say("userId", user.id);
  document.getElementById("welcomeName").textContent = user.display_name || "there";
  await checkBackend();
  await Promise.all([loadProfile(), loadStories(), loadMessages()]);
}

async function checkBackend() {
  const status = document.getElementById("backendStatus");
  try {
    await api("/api/health");
    status.textContent = "Backend connected";
    status.classList.remove("offline");
  } catch (error) {
    status.textContent = "Backend unavailable";
    status.classList.add("offline");
    say("globalMessage", `Backend check failed: ${error.message}`);
  }
}

async function loadProfile() {
  try {
    const { profile } = await api("/api/profile");
    document.getElementById("displayName").value = profile.display_name || "";
    document.getElementById("welcomeName").textContent = profile.display_name || "there";
  } catch (error) {
    say("profileMessage", error.message);
  }
}

document.getElementById("authForm").addEventListener("submit", async event => {
  event.preventDefault();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const submit = document.getElementById("authSubmit");
  submit.disabled = true;
  try {
    const result = await api(`/api/auth/${mode === "register" ? "register" : "login"}`, {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    say("authMessage", "Success!");
    await startApp(result.user);
  } catch (error) {
    say("authMessage", error.message);
  } finally {
    submit.disabled = false;
  }
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
    currentUser = null;
    appView.classList.add("hidden");
    authView.classList.remove("hidden");
    document.getElementById("logoutBtn").classList.add("hidden");
    say("globalMessage", "");
  } catch (error) {
    say("globalMessage", `Could not log out: ${error.message}`);
  }
});

document.getElementById("profileForm").addEventListener("submit", async event => {
  event.preventDefault();
  const display_name = document.getElementById("displayName").value.trim();
  try {
    const { profile } = await api("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ display_name })
    });
    document.getElementById("welcomeName").textContent = profile.display_name;
    say("profileMessage", "Profile saved.");
  } catch (error) {
    say("profileMessage", error.message);
  }
});

document.getElementById("storyForm").addEventListener("submit", async event => {
  event.preventDefault();
  const content = document.getElementById("storyText").value.trim();
  const image_url = document.getElementById("storyImage").value.trim() || null;
  if (!content) return say("storyMessage", "Write something before posting.");
  if (image_url && !/^https?:\/\//i.test(image_url)) {
    return say("storyMessage", "Image URL must use http or https.");
  }
  try {
    await api("/api/stories", {
      method: "POST",
      body: JSON.stringify({ content, image_url })
    });
    say("storyMessage", "Story posted!");
    event.target.reset();
    await loadStories();
  } catch (error) {
    say("storyMessage", error.message);
  }
});

async function loadStories() {
  const box = document.getElementById("storiesList");
  try {
    const { stories } = await api("/api/stories");
    if (!stories.length) {
      box.innerHTML = '<p class="empty">No stories yet. Create the first one!</p>';
      return;
    }
    box.innerHTML = stories.map(story => `
      <article class="story">
        <strong>${escapeHtml(story.display_name || "User")}</strong>
        <p>${escapeHtml(story.content)}</p>
        ${story.image_url ? `<img src="${escapeHtml(story.image_url)}" alt="Story image" loading="lazy" onerror="this.style.display='none'">` : ""}
        <small>${new Date(story.created_at).toLocaleString()}</small>
        ${story.user_id === currentUser.id ? `<button class="secondary delete-story" data-story-id="${escapeHtml(story.id)}" type="button">Delete story</button>` : ""}
      </article>
    `).join("");
  } catch (error) {
    box.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

document.getElementById("refreshStories").addEventListener("click", loadStories);
document.getElementById("storiesList").addEventListener("click", async event => {
  const button = event.target.closest(".delete-story");
  if (!button) return;
  button.disabled = true;
  try {
    await api(`/api/stories/${encodeURIComponent(button.dataset.storyId)}`, { method: "DELETE" });
    say("globalMessage", "Story deleted.");
    await loadStories();
  } catch (error) {
    button.disabled = false;
    say("globalMessage", `Could not delete story: ${error.message}`);
  }
});

document.getElementById("messageForm").addEventListener("submit", async event => {
  event.preventDefault();
  const receiver_id = document.getElementById("receiverId").value.trim();
  const content = document.getElementById("messageText").value.trim();
  if (!content) return say("messageStatus", "Write a message before sending.");
  if (receiver_id === currentUser.id) return say("messageStatus", "You cannot message yourself.");
  try {
    await api("/api/messages", {
      method: "POST",
      body: JSON.stringify({ receiver_id, content })
    });
    say("messageStatus", "Message sent.");
    document.getElementById("messageText").value = "";
    await loadMessages();
  } catch (error) {
    say("messageStatus", error.message);
  }
});

async function loadMessages() {
  const box = document.getElementById("messagesList");
  try {
    const { messages } = await api("/api/messages");
    if (!messages.length) {
      box.innerHTML = '<p class="empty">No messages yet.</p>';
      return;
    }
    box.innerHTML = messages.map(message => `
      <article class="message-card">
        <small>${message.sender_id === currentUser.id ? "You sent" : "Received"} · ${new Date(message.created_at).toLocaleString()}</small>
        <p>${escapeHtml(message.content)}</p>
        <small>Other user: ${escapeHtml(message.other_user_id)}</small>
      </article>
    `).join("");
  } catch (error) {
    box.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

document.getElementById("refreshMessages").addEventListener("click", loadMessages);

async function initialize() {
  if (!API_BASE_URL) {
    say("authMessage", "Set API_BASE_URL in frontend/config.js.");
    return;
  }
  try {
    await api("/api/health");
    const { user } = await api("/api/me");
    await startApp(user);
  } catch (error) {
    if (error.status !== 401) {
      say("authMessage", `Backend unavailable: ${error.message}`);
    }
  }
}

initialize();
