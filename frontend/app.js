const { SUPABASE_URL, SUPABASE_ANON_KEY, API_BASE_URL } = window.SNAPCONNECT_CONFIG || {};
const authView = document.getElementById("authView");
const appView = document.getElementById("appView");
const authMessage = document.getElementById("authMessage");
let mode = "login";
let supabaseClient = null;
let currentUser = null;
let currentAccessToken = null;

function say(id, text) { document.getElementById(id).textContent = text || ""; }
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function setMode(next) {
  mode = next;
  document.getElementById("loginTab").classList.toggle("active", mode === "login");
  document.getElementById("registerTab").classList.toggle("active", mode === "register");
  document.getElementById("authSubmit").textContent = mode === "login" ? "Login" : "Create account";
  say("authMessage", "");
}
document.getElementById("loginTab").addEventListener("click", () => setMode("login"));
document.getElementById("registerTab").addEventListener("click", () => setMode("register"));

async function startApp(user) {
  currentUser = user;
  const { data: { session } } = await supabaseClient.auth.getSession();
  currentAccessToken = session?.access_token || null;
  authView.classList.add("hidden");
  appView.classList.remove("hidden");
  document.getElementById("logoutBtn").classList.remove("hidden");
  say("userId", user.id);
  await checkBackend();
  await loadProfile();
  await Promise.all([loadStories(), loadMessages()]);
}
async function checkBackend() {
  const status = document.getElementById("backendStatus");
  if (!API_BASE_URL || !currentAccessToken) {
    status.textContent = "Backend not configured";
    status.classList.add("offline");
    return;
  }
  try {
    const response = await fetch(`${API_BASE_URL.replace(/\/$/, "")}/api/me`, {
      headers: { Authorization: `Bearer ${currentAccessToken}` }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Backend authentication failed.");
    if (result.id !== currentUser.id) throw new Error("Backend returned a different signed-in user.");
    status.textContent = "Backend connected";
    status.classList.remove("offline");
  } catch (error) {
    status.textContent = "Backend unavailable";
    status.classList.add("offline");
    say("globalMessage", `Flask API check failed: ${error.message}`);
  }
}
async function loadProfile() {
  const { data, error } = await supabaseClient.from("profiles").select("*").eq("id", currentUser.id).maybeSingle();
  if (error) return say("profileMessage", error.message);
  if (!data) {
    const fallbackName = currentUser.email?.split("@")[0] || "New user";
    const { error: insertError } = await supabaseClient.from("profiles").insert({id: currentUser.id, display_name: fallbackName});
    if (insertError) return say("profileMessage", insertError.message);
    document.getElementById("displayName").value = fallbackName;
    document.getElementById("welcomeName").textContent = fallbackName;
  } else {
    document.getElementById("displayName").value = data.display_name || "";
    document.getElementById("welcomeName").textContent = data.display_name || "there";
  }
}
document.getElementById("authForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!supabaseClient) return say("authMessage", "First add your Supabase URL and anon key in config.js.");
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const submit = document.getElementById("authSubmit");
  submit.disabled = true;
  try {
    const result = mode === "register"
      ? await supabaseClient.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin }
        })
      : await supabaseClient.auth.signInWithPassword({email, password});
    if (result.error?.message === "Invalid login credentials" && mode === "login") {
      say("authMessage", "These login details do not match an account. If you are new, choose Register to create one; otherwise check your password.");
      return;
    }
    if (result.error) throw result.error;
    if (mode === "register" && !result.data.session) {
      say("authMessage", "Registration successful. Check your email to confirm, then log in.");
    } else if (result.data.user) {
      say("authMessage", "Success!");
      await startApp(result.data.user);
    }
  } catch (err) { say("authMessage", err.message); }
  finally { submit.disabled = false; }
});
document.getElementById("refreshMessages").addEventListener("click", loadMessages);
document.getElementById("logoutBtn").addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();
  if (error) return say("globalMessage", `Could not log out: ${error.message}`);
  currentUser = null;
  currentAccessToken = null;
  appView.classList.add("hidden");
  authView.classList.remove("hidden");
  document.getElementById("logoutBtn").classList.add("hidden");
  say("globalMessage", "");
});
document.getElementById("profileForm").addEventListener("submit", async e => {
  e.preventDefault();
  const display_name = document.getElementById("displayName").value.trim();
  if (!display_name || display_name.length > 40) return say("profileMessage", "Display name must be between 1 and 40 characters.");
  const { error } = await supabaseClient.from("profiles").upsert({id: currentUser.id, display_name, updated_at: new Date().toISOString()});
  say("profileMessage", error ? error.message : "Profile saved.");
  if (!error) document.getElementById("welcomeName").textContent = display_name;
});
document.getElementById("storyForm").addEventListener("submit", async e => {
  e.preventDefault();
  const content = document.getElementById("storyText").value.trim();
  const image_url = document.getElementById("storyImage").value.trim() || null;
  if (!content) return say("storyMessage", "Write something before posting.");
  if (image_url && !/^https?:\/\//i.test(image_url)) return say("storyMessage", "Image URL must use http or https.");
  const { error } = await supabaseClient.from("stories").insert({user_id: currentUser.id, content, image_url});
  say("storyMessage", error ? error.message : "Story posted!");
  if (!error) { e.target.reset(); await loadStories(); }
});
async function loadStories() {
  const box = document.getElementById("storiesList");
  const { data, error } = await supabaseClient.from("stories").select("id,content,image_url,created_at,user_id,profiles(display_name)").gt("expires_at", new Date().toISOString()).order("created_at", {ascending:false}).limit(30);
  if (error) { box.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`; return; }
  if (!data.length) { box.innerHTML = '<p class="empty">No stories yet. Create the first one!</p>'; return; }
  box.innerHTML = data.map(s => `<article class="story"><strong>${escapeHtml(s.profiles?.display_name || "User")}</strong><p>${escapeHtml(s.content)}</p>${s.image_url ? `<img src="${escapeHtml(s.image_url)}" alt="Story image" loading="lazy" onerror="this.style.display='none'">` : ""}<small>${new Date(s.created_at).toLocaleString()}</small>${s.user_id === currentUser.id ? `<button class="secondary delete-story" data-story-id="${s.id}" type="button">Delete story</button>` : ""}</article>`).join("");
}
document.getElementById("refreshStories").addEventListener("click", loadStories);
document.getElementById("storiesList").addEventListener("click", async event => {
  const button = event.target.closest(".delete-story");
  if (!button) return;
  button.disabled = true;
  const { error } = await supabaseClient.from("stories").delete().eq("id", button.dataset.storyId).eq("user_id", currentUser.id);
  if (error) {
    button.disabled = false;
    say("globalMessage", `Could not delete story: ${error.message}`);
    return;
  }
  say("globalMessage", "Story deleted.");
  await loadStories();
});
document.getElementById("messageForm").addEventListener("submit", async e => {
  e.preventDefault();
  const receiver_id = document.getElementById("receiverId").value.trim();
  const content = document.getElementById("messageText").value.trim();
  if (!content) return say("messageStatus", "Write a message before sending.");
  if (receiver_id === currentUser.id) return say("messageStatus", "You cannot send a message to yourself.");
  const { error } = await supabaseClient.from("messages").insert({sender_id: currentUser.id, receiver_id, content});
  say("messageStatus", error ? error.message : "Message sent.");
  if (!error) { document.getElementById("messageText").value = ""; await loadMessages(); }
});
async function loadMessages() {
  const box = document.getElementById("messagesList");
  const { data, error } = await supabaseClient.from("messages").select("id,sender_id,receiver_id,content,created_at").or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`).order("created_at",{ascending:false}).limit(30);
  if (error) { box.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`; return; }
  if (!data.length) { box.innerHTML = '<p class="empty">No messages yet.</p>'; return; }
  box.innerHTML = data.map(m => `<article class="message-card"><small>${m.sender_id === currentUser.id ? "You sent" : "Received"} · ${new Date(m.created_at).toLocaleString()}</small><p>${escapeHtml(m.content)}</p><small>Other user: ${escapeHtml(m.sender_id === currentUser.id ? m.receiver_id : m.sender_id)}</small></article>`).join("");
}
async function initialize() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_URL.includes("YOUR_PROJECT")) {
    say("authMessage", "Setup needed: add your Supabase Project URL and anon key in frontend/config.js.");
    return;
  }
  if (!window.supabase) {
    say("authMessage", "Supabase client could not be loaded. Check your internet connection and reload.");
    return;
  }
  try {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (session?.user) await startApp(session.user);
    supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      if (nextSession?.user && nextSession.user.id !== currentUser?.id) {
        window.setTimeout(() => startApp(nextSession.user), 0);
      } else if (!nextSession) {
        currentUser = null;
        currentAccessToken = null;
        appView.classList.add("hidden");
        authView.classList.remove("hidden");
        document.getElementById("logoutBtn").classList.add("hidden");
      }
    });
  } catch (error) {
    say("authMessage", `Could not initialize SnapConnect: ${error.message}`);
  }
}
initialize();
