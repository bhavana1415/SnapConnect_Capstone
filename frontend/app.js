const { SUPABASE_URL, SUPABASE_ANON_KEY, API_BASE_URL } = window.SNAPCONNECT_CONFIG || {};
const authView = document.getElementById("authView");
const appView = document.getElementById("appView");
const authMessage = document.getElementById("authMessage");
let mode = "login";
let supabaseClient = null;
let currentUser = null;
let currentAccessToken = null;
let messageChannel = null;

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
document.getElementById("copyUserId").addEventListener("click", async () => {
  if (!navigator.clipboard?.writeText) {
    return say("profileMessage", "Clipboard access is unavailable. Select and copy the account ID above.");
  }
  try {
    await navigator.clipboard.writeText(currentUser.id);
    say("profileMessage", "Account ID copied.");
  } catch (error) {
    say("profileMessage", `Could not copy account ID: ${error.message}`);
  }
});

async function startApp(user) {
  currentUser = user;
  const { data: { session } } = await supabaseClient.auth.getSession();
  currentAccessToken = session?.access_token || null;
  authView.classList.add("hidden");
  appView.classList.remove("hidden");
  document.getElementById("appNav").classList.remove("hidden");
  document.getElementById("logoutBtn").classList.remove("hidden");
  say("userId", user.id);
  await checkBackend();
  await loadProfile();
  await Promise.all([loadStories(), loadMessages(), loadFriends()]);
  await subscribeToMessages();
}
async function subscribeToMessages() {
  if (messageChannel) await supabaseClient.removeChannel(messageChannel);
  messageChannel = supabaseClient.channel(`messages:${currentUser.id}`)
    .on("postgres_changes", {event:"*", schema:"public", table:"messages"}, payload => {
      const message = payload.new || payload.old;
      if (message?.sender_id === currentUser.id || message?.receiver_id === currentUser.id) {
        loadMessages();
      }
    })
    .subscribe();
}
async function checkBackend() {
  const status = document.getElementById("backendStatus");
  if (!API_BASE_URL) {
    status.textContent = "Backend not configured";
    status.classList.add("offline");
    return;
  }
  try {
    const { data: { session }, error: sessionError } = await supabaseClient.auth.getSession();
    if (sessionError) throw sessionError;
    currentAccessToken = session?.access_token || null;
    if (!currentAccessToken) throw new Error("No active Supabase session.");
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
  stopCamera();
  clearSelectedSnap();
  if (messageChannel) {
    await supabaseClient.removeChannel(messageChannel);
    messageChannel = null;
  }
  const { error } = await supabaseClient.auth.signOut();
  if (error) return say("globalMessage", `Could not log out: ${error.message}`);
  currentUser = null;
  currentAccessToken = null;
  appView.classList.add("hidden");
  authView.classList.remove("hidden");
  document.getElementById("appNav").classList.add("hidden");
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
document.getElementById("friendRequestForm").addEventListener("submit", async e => {
  e.preventDefault();
  const addressee_id = document.getElementById("friendId").value.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(addressee_id)) {
    return say("friendMessage", "Enter a valid account ID.");
  }
  if (addressee_id === currentUser.id) return say("friendMessage", "You cannot add your own account.");
  const submit = e.target.querySelector("button[type='submit']");
  submit.disabled = true;
  try {
    const { data: outgoing, error: outgoingError } = await supabaseClient.from("friendships")
      .select("id,status").eq("requester_id", currentUser.id).eq("addressee_id", addressee_id).maybeSingle();
    if (outgoingError) throw outgoingError;
    const { data: incoming, error: incomingError } = await supabaseClient.from("friendships")
      .select("id,status").eq("requester_id", addressee_id).eq("addressee_id", currentUser.id).maybeSingle();
    if (incomingError) throw incomingError;
    if (outgoing?.status === "accepted" || incoming?.status === "accepted") {
      say("friendMessage", "You are already friends.");
      return;
    }
    if (outgoing) {
      say("friendMessage", "Your friend request is already pending.");
      return;
    }
    if (incoming) {
      say("friendMessage", "This person already sent you a request. Accept it below.");
      return;
    }
    const { error } = await supabaseClient.from("friendships").insert({
      requester_id: currentUser.id,
      addressee_id
    });
    if (error) throw error;
    e.target.reset();
    say("friendMessage", "Friend request sent.");
    await loadFriends();
  } catch (error) {
    say("friendMessage", error.message);
  } finally {
    submit.disabled = false;
  }
});
async function loadFriends() {
  const box = document.getElementById("friendList");
  const { data, error } = await supabaseClient.from("friendships")
    .select("id,requester_id,addressee_id,status,requester:profiles!friendships_requester_id_fkey(display_name),addressee:profiles!friendships_addressee_id_fkey(display_name)")
    .or(`requester_id.eq.${currentUser.id},addressee_id.eq.${currentUser.id}`)
    .order("created_at", {ascending:false});
  if (error) {
    box.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
    return;
  }
  if (!data.length) {
    box.innerHTML = '<p class="empty">No friends or requests yet.</p>';
    return;
  }
  box.innerHTML = data.map(friendship => {
    const incoming = friendship.addressee_id === currentUser.id && friendship.status === "pending";
    const otherId = friendship.requester_id === currentUser.id ? friendship.addressee_id : friendship.requester_id;
    const otherProfile = friendship.requester_id === currentUser.id ? friendship.addressee : friendship.requester;
    const otherName = escapeHtml(otherProfile?.display_name || "SnapConnect user");
    const action = incoming
      ? `<button class="secondary" data-friend-action="accept" data-friend-id="${friendship.id}" type="button">Accept</button>`
      : friendship.status === "accepted"
        ? `<button class="secondary" data-friend-action="message" data-user-id="${otherId}" type="button">Message</button>`
        : `<small>Request sent</small>`;
    const remove = incoming || friendship.status === "pending"
      ? `<button class="text-button" data-friend-action="remove" data-friend-id="${friendship.id}" type="button">${incoming ? "Decline" : "Cancel"}</button>`
      : "";
    return `<article class="friend-row"><div><strong>${otherName}</strong><small>${friendship.status === "accepted" ? "Friend" : incoming ? "Incoming request" : "Pending"}</small></div><div class="friend-actions">${action}${remove}</div></article>`;
  }).join("");
}
document.getElementById("friendList").addEventListener("click", async event => {
  const button = event.target.closest("[data-friend-action]");
  if (!button) return;
  if (button.dataset.friendAction === "message") {
    document.getElementById("receiverId").value = button.dataset.userId;
    document.getElementById("receiverId").scrollIntoView({behavior:"smooth", block:"center"});
    say("messageStatus", "Friend selected. Write your message below.");
    return;
  }
  button.disabled = true;
  const request = supabaseClient.from("friendships").update({status:"accepted"})
    .eq("id", button.dataset.friendId).eq("status", "pending");
  const { error } = button.dataset.friendAction === "accept"
    ? await request
    : await supabaseClient.from("friendships").delete().eq("id", button.dataset.friendId);
  if (error) {
    button.disabled = false;
    say("friendMessage", `Could not update friend request: ${error.message}`);
    return;
  }
  say("friendMessage", button.dataset.friendAction === "accept" ? "Friend request accepted." : "Friend request removed.");
  await loadFriends();
});
let cameraStream = null;
let pendingSnap = null;
let previewObjectUrl = null;

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }
  document.getElementById("cameraVideo").srcObject = null;
  document.getElementById("cameraPanel").classList.add("hidden");
}

function clearSelectedSnap() {
  if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
  previewObjectUrl = null;
  pendingSnap = null;
  document.getElementById("snapPreview").removeAttribute("src");
  document.getElementById("snapPreviewBox").classList.add("hidden");
  document.getElementById("galleryInput").value = "";
}

function selectSnap(file) {
  if (!file) return;
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    say("storyMessage", "Choose a JPG, PNG, or WebP photo.");
    return;
  }
  if (!file.size || file.size > 10 * 1024 * 1024) {
    say("storyMessage", "Photo must be smaller than 10 MB.");
    return;
  }
  stopCamera();
  if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
  pendingSnap = file;
  previewObjectUrl = URL.createObjectURL(file);
  document.getElementById("snapPreview").src = previewObjectUrl;
  document.getElementById("snapFileName").textContent = file.name;
  document.getElementById("snapPreviewBox").classList.remove("hidden");
  say("storyMessage", "Photo ready. Add a caption and share your Snap.");
}

document.getElementById("galleryInput").addEventListener("change", event => {
  selectSnap(event.target.files[0]);
});
document.getElementById("openCamera").addEventListener("click", async event => {
  const button = event.currentTarget;
  if (!navigator.mediaDevices?.getUserMedia) {
    say("storyMessage", "Camera access is unavailable in this browser. Choose a photo from your gallery instead.");
    return;
  }
  button.disabled = true;
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } }
    });
    const video = document.getElementById("cameraVideo");
    video.srcObject = cameraStream;
    document.getElementById("cameraPanel").classList.remove("hidden");
    await video.play();
    say("storyMessage", "Camera is ready. Take a Snap when you are set.");
  } catch (error) {
    stopCamera();
    say("storyMessage", `Could not open the camera: ${error.message}. Check camera permission or choose a photo from your gallery.`);
  } finally {
    button.disabled = false;
  }
});
document.getElementById("closeCamera").addEventListener("click", () => {
  stopCamera();
  say("storyMessage", "");
});
document.getElementById("captureSnap").addEventListener("click", async () => {
  const video = document.getElementById("cameraVideo");
  if (!video.videoWidth || !video.videoHeight) {
    say("storyMessage", "The camera is still starting. Try again in a moment.");
    return;
  }
  const scale = Math.min(1, 1600 / video.videoWidth, 1600 / video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    say("storyMessage", "This browser could not prepare the photo. Choose an image from your gallery instead.");
    return;
  }
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) {
    say("storyMessage", "The camera could not capture a photo. Please try again.");
    return;
  }
  selectSnap(new File([blob], `snap-${Date.now()}.jpg`, {type: "image/jpeg"}));
});
document.getElementById("clearSnap").addEventListener("click", () => {
  clearSelectedSnap();
  say("storyMessage", "Photo removed.");
});
window.addEventListener("pagehide", stopCamera);

document.getElementById("storyForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const caption = document.getElementById("storyText").value.trim();
  const imageUrl = document.getElementById("storyImage").value.trim();
  if (!pendingSnap && !imageUrl && !caption) {
    return say("storyMessage", "Take a Snap, choose a photo, or write a caption before sharing.");
  }
  if (pendingSnap && imageUrl) {
    return say("storyMessage", "Choose a photo or an image URL, not both.");
  }
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    return say("storyMessage", "Image URL must use http or https.");
  }

  const submit = form.querySelector("button[type='submit']");
  submit.disabled = true;
  let uploadedPath = null;
  try {
    if (pendingSnap) {
      const extension = {"image/jpeg":"jpg", "image/png":"png", "image/webp":"webp"}[pendingSnap.type];
      uploadedPath = `${currentUser.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabaseClient.storage.from("snap-media").upload(
        uploadedPath,
        pendingSnap,
        {contentType: pendingSnap.type, cacheControl: "3600", upsert: false}
      );
      if (uploadError) throw uploadError;
    }

    const { error } = await supabaseClient.from("stories").insert({
      user_id: currentUser.id,
      content: caption || "📸 Snap",
      image_url: uploadedPath || imageUrl || null
    });
    if (error) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabaseClient.storage.from("snap-media").remove([uploadedPath]);
        if (cleanupError) {
          throw new Error(`${error.message}; uploaded photo cleanup also failed: ${cleanupError.message}`);
        }
      }
      throw error;
    }

    form.reset();
    clearSelectedSnap();
    say("storyMessage", "Your Snap is shared and will expire in 24 hours.");
    await loadStories();
  } catch (error) {
    say("storyMessage", `Could not share your Snap: ${error.message}`);
  } finally {
    submit.disabled = false;
  }
});
async function loadStories() {
  const box = document.getElementById("storiesList");
  const { data, error } = await supabaseClient.from("stories")
    .select("id,content,image_url,created_at,user_id,profiles!stories_user_id_fkey(display_name),story_reactions(emoji,user_id)")
    .gt("expires_at", new Date().toISOString()).order("created_at", {ascending:false}).limit(30);
  if (error) { box.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`; return; }
  if (!data.length) { box.innerHTML = '<p class="empty">No stories yet. Create the first one!</p>'; return; }
  const emojis = ["❤️", "😂", "🔥", "👏"];
  const stories = await Promise.all(data.map(async story => {
    if (!story.image_url || /^https?:\/\//i.test(story.image_url)) {
      return {...story, displayImageUrl: story.image_url, mediaError: null};
    }
    const {data: signed, error: signedError} = await supabaseClient.storage
      .from("snap-media").createSignedUrl(story.image_url, 3600);
    return {...story, displayImageUrl: signed?.signedUrl || null, mediaError: signedError?.message || null};
  }));
  box.innerHTML = stories.map(s => {
    const reactions = s.story_reactions || [];
    const reactionButtons = emojis.map(emoji => {
      const count = reactions.filter(reaction => reaction.emoji === emoji).length;
      const own = reactions.some(reaction => reaction.emoji === emoji && reaction.user_id === currentUser.id);
      return `<button class="story-reaction${own ? " active" : ""}" data-story-id="${s.id}" data-emoji="${emoji}" data-own="${own}" type="button" aria-label="${emoji} reaction, ${count} total">${emoji}<span>${count || ""}</span></button>`;
    }).join("");
    const photo = s.displayImageUrl
      ? `<img class="snap-image" src="${escapeHtml(s.displayImageUrl)}" alt="Snap shared by ${escapeHtml(s.profiles?.display_name || "User")}" loading="lazy" onerror="this.style.display='none'">`
      : s.mediaError ? `<p class="media-error">Photo unavailable: ${escapeHtml(s.mediaError)}</p>` : "";
    return `<article class="story" data-story-path="${escapeHtml(s.image_url || "")}"><strong>${escapeHtml(s.profiles?.display_name || "User")}</strong><p>${escapeHtml(s.content)}</p>${photo}<small>${new Date(s.created_at).toLocaleString()}</small><div class="story-reactions">${reactionButtons}</div>${s.user_id === currentUser.id ? `<button class="secondary delete-story" data-story-id="${s.id}" type="button">Delete story</button>` : ""}</article>`;
  }).join("");
}
document.getElementById("refreshStories").addEventListener("click", loadStories);
document.getElementById("storiesList").addEventListener("click", async event => {
  const reactionButton = event.target.closest(".story-reaction");
  if (reactionButton) {
    reactionButton.disabled = true;
    const query = reactionButton.dataset.own === "true"
      ? supabaseClient.from("story_reactions").delete()
          .eq("story_id", reactionButton.dataset.storyId).eq("user_id", currentUser.id)
      : supabaseClient.from("story_reactions").upsert({
          story_id: reactionButton.dataset.storyId,
          user_id: currentUser.id,
          emoji: reactionButton.dataset.emoji
        }, {onConflict:"story_id,user_id"});
    const { error } = await query;
    if (error) {
      reactionButton.disabled = false;
      say("globalMessage", `Could not update story reaction: ${error.message}`);
      return;
    }
    await loadStories();
    return;
  }
  const button = event.target.closest(".delete-story");
  if (!button) return;
  button.disabled = true;
  const {data: story, error: storyError} = await supabaseClient.from("stories")
    .select("image_url").eq("id", button.dataset.storyId).eq("user_id", currentUser.id).maybeSingle();
  if (storyError) {
    button.disabled = false;
    say("globalMessage", `Could not load story before deleting it: ${storyError.message}`);
    return;
  }
  const { error } = await supabaseClient.from("stories").delete().eq("id", button.dataset.storyId).eq("user_id", currentUser.id);
  if (error) {
    button.disabled = false;
    say("globalMessage", `Could not delete story: ${error.message}`);
    return;
  }
  let cleanupMessage = "Story deleted.";
  if (story?.image_url && !/^https?:\/\//i.test(story.image_url)) {
    const {error: cleanupError} = await supabaseClient.storage.from("snap-media").remove([story.image_url]);
    if (cleanupError) cleanupMessage = `Story deleted, but its stored photo could not be removed: ${cleanupError.message}`;
  }
  say("globalMessage", cleanupMessage);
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
  box.innerHTML = data.map(m => `<article class="message-card"><small>${m.sender_id === currentUser.id ? "You sent" : "Received"} · ${new Date(m.created_at).toLocaleString()}</small><p>${escapeHtml(m.content)}</p><small>Other user: ${escapeHtml(m.sender_id === currentUser.id ? m.receiver_id : m.sender_id)}</small>${m.sender_id === currentUser.id ? `<button class="text-button delete-message" data-message-id="${m.id}" type="button">Delete message</button>` : ""}</article>`).join("");
}
document.getElementById("messagesList").addEventListener("click", async event => {
  const button = event.target.closest(".delete-message");
  if (!button) return;
  button.disabled = true;
  const { error } = await supabaseClient.from("messages").delete()
    .eq("id", button.dataset.messageId).eq("sender_id", currentUser.id);
  if (error) {
    button.disabled = false;
    say("messageStatus", `Could not delete message: ${error.message}`);
    return;
  }
  say("messageStatus", "Message deleted.");
  await loadMessages();
});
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
        stopCamera();
        clearSelectedSnap();
        currentUser = null;
        currentAccessToken = null;
        appView.classList.add("hidden");
        authView.classList.remove("hidden");
        document.getElementById("appNav").classList.add("hidden");
        document.getElementById("logoutBtn").classList.add("hidden");
      }
    });
  } catch (error) {
    say("authMessage", `Could not initialize SnapConnect: ${error.message}`);
  }
}
initialize();
