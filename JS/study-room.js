/* =====================================================
   ZUNIO STUDY ROOM — UI PROTOTYPE
   Theme Mood + Room Lock + Meeting Controls
   LiveKit connection will be added later.
   Never place LiveKit API Secret in this browser file.
===================================================== */

// =====================================================
// THEME MOOD
// =====================================================

const themeMood = document.getElementById("themeMood");
const THEME_KEY = "zunio-study-theme";

function applyTheme(theme) {
  const allowedThemes = [
    "midnight",
    "ocean",
    "purple",
    "emerald",
    "sunset",
    "light"
  ];

  const selectedTheme = allowedThemes.includes(theme)
    ? theme
    : "midnight";

  document.documentElement.dataset.theme = selectedTheme;

  if (themeMood) {
    themeMood.value = selectedTheme;
  }

  localStorage.setItem(THEME_KEY, selectedTheme);
}

// Load saved theme
applyTheme(localStorage.getItem(THEME_KEY) || "midnight");

// Change theme
themeMood?.addEventListener("change", () => {
  applyTheme(themeMood.value);
});


// =====================================================
// DOM ELEMENTS
// =====================================================

const lobbyView = document.getElementById("lobbyView");
const meetingView = document.getElementById("meetingView");

const createRoomBtn = document.getElementById("createRoomBtn");
const createLockToggle = document.getElementById("createLockToggle");
const createPasswordWrap = document.getElementById("createPasswordWrap");
const createRoomPassword = document.getElementById("createRoomPassword");

const joinPasswordWrap = document.getElementById("joinPasswordWrap");
const joinRoomPassword = document.getElementById("joinRoomPassword");

const meetingLockBtn = document.getElementById("meetingLockBtn");
const roomPrivacyLabel = document.getElementById("roomPrivacyLabel");

const joinRoomForm = document.getElementById("joinRoomForm");
const roomCodeInput = document.getElementById("roomCodeInput");
const joinMessage = document.getElementById("joinMessage");

const meetingRoomCode = document.getElementById("meetingRoomCode");
const meetingRoomName = document.getElementById("meetingRoomName");

const copyRoomBtn = document.getElementById("copyRoomBtn");
const inviteCopyBtn = document.getElementById("inviteCopyBtn");

const backToLobbyBtn = document.getElementById("backToLobbyBtn");
const leaveBtn = document.getElementById("leaveBtn");

const micBtn = document.getElementById("micBtn");
const cameraBtn = document.getElementById("cameraBtn");
const screenBtn = document.getElementById("screenBtn");

const participantsBtn = document.getElementById("participantsBtn");
const participantsPanel = document.getElementById("participantsPanel");
const closeParticipantsBtn = document.getElementById("closeParticipantsBtn");

const toast = document.getElementById("toast");


// =====================================================
// ROOM STATE
// =====================================================

let currentRoomId = "";
let isHost = false;
let currentRoomLocked = false;

let micEnabled = true;
let cameraEnabled = true;
let screenEnabled = false;

let toastTimer;

const ROOM_STORE_KEY = "zunioStudyRoomsDemo";


// =====================================================
// ROOM FUNCTIONS
// =====================================================

function makeRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  let result = "";

  for (let i = 0; i < 6; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }

  return result;
}

function readRooms() {
  try {
    return JSON.parse(localStorage.getItem(ROOM_STORE_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeRoom(roomId, roomData) {
  const rooms = readRooms();

  rooms[roomId] = roomData;

  localStorage.setItem(ROOM_STORE_KEY, JSON.stringify(rooms));
}


// =====================================================
// TOAST
// =====================================================

function showToast(message) {
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}


// =====================================================
// OPEN ROOM
// =====================================================

function openRoom(roomId, host = false, roomData = {}) {
  currentRoomId = roomId.toUpperCase();

  isHost = host;

  currentRoomLocked = Boolean(roomData.locked);

  if (host) {
    writeRoom(currentRoomId, {
      locked: currentRoomLocked,
      password: roomData.password || "",
      createdAt: Date.now()
    });
  }

  meetingRoomCode.textContent = currentRoomId;

  meetingRoomName.textContent = host
    ? "Your Study Room"
    : "Study Room";

  document.getElementById("hostBadge")
    .classList.toggle("hidden", !host);

  meetingLockBtn.classList.toggle("hidden", !host);

  updateLockUI();

  lobbyView.classList.add("hidden");

  meetingView.classList.remove("hidden");

  participantsPanel.classList.add("hidden");

  document.getElementById("participantCount").textContent =
    "1 participant";

  document.getElementById("panelParticipantCount").textContent =
    "1 person in this room";

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });

  showToast(
    host
      ? "Study Room created. Share the Room ID!"
      : "Joined the room preview."
  );
}


// =====================================================
// CLOSE ROOM
// =====================================================

function closeRoom() {
  meetingView.classList.add("hidden");

  lobbyView.classList.remove("hidden");

  participantsPanel.classList.add("hidden");

  currentRoomId = "";

  isHost = false;

  currentRoomLocked = false;

  joinPasswordWrap.classList.add("hidden");

  joinRoomPassword.value = "";

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}


// =====================================================
// COPY ROOM ID
// =====================================================

async function copyRoomId() {
  if (!currentRoomId) return;

  try {
    await navigator.clipboard.writeText(currentRoomId);

    showToast("Room ID copied!");

  } catch {
    showToast(`Room ID: ${currentRoomId}`);
  }
}


// =====================================================
// CREATE ROOM LOCK
// =====================================================

createLockToggle.addEventListener("change", () => {
  createPasswordWrap.classList.toggle(
    "hidden",
    !createLockToggle.checked
  );

  createRoomPassword.required = createLockToggle.checked;
});

createRoomBtn.addEventListener("click", () => {
  const locked = createLockToggle.checked;

  const password = createRoomPassword.value;

  if (locked && password.length < 4) {
    showToast("Set a password with at least 4 characters.");

    createRoomPassword.focus();

    return;
  }

  openRoom(
    makeRoomId(),
    true,
    {
      locked,
      password
    }
  );
});


// =====================================================
// JOIN ROOM
// =====================================================

joinRoomForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const roomId = roomCodeInput.value
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();

  if (!roomId) {
    joinMessage.textContent = "Please enter a Room ID.";

    roomCodeInput.focus();

    return;
  }

  if (!/^[A-Z0-9-]{4,12}$/.test(roomId)) {
    joinMessage.textContent =
      "Room ID must be 4–12 letters or numbers.";

    return;
  }

  const rooms = readRooms();

  const room = rooms[roomId];

  if (!room) {
    joinMessage.textContent =
      "Room not found on this browser. Live server connection is not active yet.";

    return;
  }

  if (
    room.locked &&
    !joinPasswordWrap.classList.contains("hidden") &&
    joinRoomPassword.value !== room.password
  ) {
    joinMessage.textContent = "Incorrect room password.";

    return;
  }

  if (
    room.locked &&
    joinPasswordWrap.classList.contains("hidden")
  ) {
    joinPasswordWrap.classList.remove("hidden");

    joinRoomPassword.focus();

    joinMessage.textContent =
      "This meeting is locked. Enter its password to continue.";

    return;
  }

  joinMessage.textContent = "";

  openRoom(roomId, false, room);
});


// =====================================================
// MEETING LOCK UI
// =====================================================

function updateLockUI() {
  meetingLockBtn.innerHTML = currentRoomLocked
    ? '<i class="fa-solid fa-lock"></i> Unlock meeting'
    : '<i class="fa-solid fa-lock-open"></i> Lock meeting';

  meetingLockBtn.classList.toggle(
    "is-locked",
    currentRoomLocked
  );

  roomPrivacyLabel.innerHTML = currentRoomLocked
    ? '<i class="fa-solid fa-lock"></i> Locked meeting'
    : '<i class="fa-solid fa-lock-open"></i> Public room';
}


// =====================================================
// HOST LOCK / UNLOCK
// =====================================================

meetingLockBtn.addEventListener("click", () => {
  if (!isHost) return;

  const rooms = readRooms();

  const room = rooms[currentRoomId] || {
    password: ""
  };

  if (!currentRoomLocked) {
    const password = window.prompt(
      "Set a password for this meeting (at least 4 characters):"
    );

    if (password === null) return;

    if (password.length < 4) {
      showToast("Password must be at least 4 characters.");

      return;
    }

    room.password = password;

    room.locked = true;

  } else {
    room.locked = false;

    room.password = "";
  }

  writeRoom(currentRoomId, room);

  currentRoomLocked = Boolean(room.locked);

  updateLockUI();

  showToast(
    currentRoomLocked
      ? "Meeting locked. Password is required to join."
      : "Meeting unlocked. Public joining is enabled."
  );
});


// =====================================================
// ROOM NAVIGATION
// =====================================================

copyRoomBtn.addEventListener("click", copyRoomId);

inviteCopyBtn.addEventListener("click", copyRoomId);

backToLobbyBtn.addEventListener("click", closeRoom);

leaveBtn.addEventListener("click", () => {
  if (isHost) {
    const shouldEnd = window.confirm(
      "End this Study Room preview and return to the lobby?"
    );

    if (!shouldEnd) return;
  }

  closeRoom();

  showToast("You left the Study Room.");
});


// =====================================================
// MEETING CONTROLS
// =====================================================

function setControlState(
  button,
  enabled,
  labelOn,
  labelOff
) {
  button.classList.toggle("active", enabled);

  button.classList.toggle("off", !enabled);

  const small = button.querySelector("small");

  if (small) {
    small.textContent = enabled
      ? labelOn
      : labelOff;
  }
}


// =====================================================
// MICROPHONE
// =====================================================

micBtn.addEventListener("click", () => {
  micEnabled = !micEnabled;

  setControlState(
    micBtn,
    micEnabled,
    "Mic",
    "Muted"
  );

  micBtn.querySelector(".control-icon i").className =
    micEnabled
      ? "fa-solid fa-microphone"
      : "fa-solid fa-microphone-slash";

  showToast(
    micEnabled
      ? "Microphone UI turned on."
      : "Microphone UI muted."
  );
});


// =====================================================
// CAMERA
// =====================================================

cameraBtn.addEventListener("click", () => {
  cameraEnabled = !cameraEnabled;

  setControlState(
    cameraBtn,
    cameraEnabled,
    "Camera",
    "Camera off"
  );

  cameraBtn.querySelector(".control-icon i").className =
    cameraEnabled
      ? "fa-solid fa-video"
      : "fa-solid fa-video-slash";

  const avatar = document.querySelector(".self-placeholder");

  if (avatar) {
    avatar.style.opacity = cameraEnabled
      ? "1"
      : ".45";
  }

  showToast(
    cameraEnabled
      ? "Camera UI turned on."
      : "Camera UI turned off."
  );
});


// =====================================================
// SCREEN SHARE
// =====================================================

screenBtn.addEventListener("click", async () => {
  // UI-only placeholder.
  // Real display capture will be connected with LiveKit later.

  screenEnabled = !screenEnabled;

  setControlState(
    screenBtn,
    screenEnabled,
    "Share",
    "Stop share"
  );

  showToast(
    screenEnabled
      ? "Screen sharing UI enabled. LiveKit connection is not active yet."
      : "Screen sharing stopped."
  );
});


// =====================================================
// PARTICIPANTS PANEL
// =====================================================

participantsBtn.addEventListener("click", () => {
  participantsPanel.classList.toggle("hidden");
});

closeParticipantsBtn.addEventListener("click", () => {
  participantsPanel.classList.add("hidden");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    participantsPanel.classList.add("hidden");
  }
});