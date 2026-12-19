/* ==============================================
   ZUNIO PROFILE
   Account ID + Public Profile + Collections
   Follow + Notifications + Notes
============================================== */

import { auth } from "./firebase-config.js";

import {
    onAuthStateChanged,
    updateProfile,
    sendPasswordResetEmail,
    signOut,
    deleteUser
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";

import {
    getFirestore,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    collection,
    query,
    where,
    onSnapshot,
    getDocs,
    addDoc,
    serverTimestamp,
    arrayUnion,
    arrayRemove,
    runTransaction,
    orderBy,
    limit,
    writeBatch
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

const db = getFirestore(auth.app);
const THEME_KEY = "zunioTheme";
const LEGACY_SAVED_KEY = "zunioSavedNotes";
const $ = s => document.querySelector(s);

const el = {
    avatar: $("#profileAvatar"),
    name: $("#profileName"),
    email: $("#profileEmail"),
    accountId: $("#userId"),
    profileMessage: $("#profileMessage"),
    notesCount: $("#notesCount"),
    followers: $("#followersCount"),
    following: $("#followingCount"),
    noteForm: $("#noteFormElement"),
    noteTitle: $("#noteTitle"),
    noteContent: $("#noteContent"),
    noteCollection: $("#noteCollection"),
    publish: $("#publishButton"),
    formMessage: $("#formMessage"),
    notesList: $("#myNotesList"),
    notesEmpty: $("#myNotesEmpty"),
    notesMessage: $("#myNotesMessage"),
    notesHeading: $("#notesHeading"),
    followForm: $("#followForm"),
    followInput: $("#followUserId"),
    followResult: $("#followResult"),
    peopleSection: $("#peopleSection"),
    peopleTitle: $("#peopleTitle"),
    peopleList: $("#peopleList"),
    settings: $("#settingsDialog"),
    settingsMessage: $("#settingsMessage"),
    login: $("#loginButton"),
    searchPanel: $("#searchPanel"),
    notificationPanel: $("#notificationPanel"),
    notificationList: $("#notificationList"),
    notificationBadge: $("#notificationBadge"),
    collectionList: $("#collectionList"),
    collectionEmpty: $("#collectionEmpty"),
    collectionDialog: $("#collectionDialog"),
    collectionForm: $("#collectionForm"),
    collectionName: $("#collectionName"),
    collectionMessage: $("#collectionMessage"),
    publicFollow: $("#publicFollowButton")
};

let currentUser = null;
let viewedUid = null;
let viewedProfile = null;
let isOwner = true;
let currentTab = "uploaded";
let selectedCollectionId = null;

let allNotes = [];
let savedNotes = [];
let followingIds = [];
let collectionsList = [];

let unsubscribers = [];
let savedLoadVersion = 0;
let notificationItems = [];
let knownNoteLikes = new Map();

const stopListeners = () => {
    unsubscribers.forEach(fn => {
        try { fn(); } catch {}
    });
    unsubscribers = [];
};

const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]);

function message(node, value, error = false) {
    if (!node) return;
    node.textContent = value;
    node.style.color = error ? "#dc2626" : "";
}

function displayName(profile = {}) {
    return profile.displayName ||
        profile.name ||
        profile.email?.split("@")[0] ||
        "Learner";
}

function accountIdFormat(id) {
    return String(id || "").toUpperCase().replace(/\s/g, "");
}

/* ==============================================
   THEME
============================================== */

function applyTheme(theme) {
    const value = ["light", "dark", "system"].includes(theme)
        ? theme : "system";

    const resolved = value === "system"
        ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
        : value;

    document.documentElement.dataset.theme = resolved;

    const select = $("#themeSelect");
    if (select) select.value = value;
}

applyTheme(localStorage.getItem(THEME_KEY) || "system");

$("#themeSelect")?.addEventListener("change", e => {
    localStorage.setItem(THEME_KEY, e.target.value);
    applyTheme(e.target.value);
});

/* ==============================================
   ACCOUNT ID
   Permanent ZNIO- + 6 digits
============================================== */

function randomAccountId() {
    const number = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
    return `ZNIO-${String(number).padStart(6, "0")}`;
}

async function ensureAccountId(user) {
    const profileRef = doc(db, "userProfiles", user.uid);
    const existing = await getDoc(profileRef);

    if (existing.exists() && existing.data().accountId) {
        return existing.data().accountId;
    }

    for (let attempt = 0; attempt < 12; attempt++) {
        const accountId = randomAccountId();
        const reservationRef = doc(db, "accountIds", accountId);

        try {
            await runTransaction(db, async transaction => {
                const profileSnap = await transaction.get(profileRef);
                const idSnap = await transaction.get(reservationRef);

                if (profileSnap.exists() && profileSnap.data().accountId) {
                    return;
                }

                if (idSnap.exists()) {
                    throw new Error("ACCOUNT_ID_TAKEN");
                }

                transaction.set(reservationRef, {
                    uid: user.uid,
                    createdAt: serverTimestamp()
                });

                transaction.set(profileRef, {
                    uid: user.uid,
                    accountId,
                    displayName: user.displayName ||
                        user.email?.split("@")[0] || "Learner",
                    email: user.email || "",
                    following: [],
                    createdAt: serverTimestamp()
                }, { merge: true });
            });

            const latest = await getDoc(profileRef);
            return latest.data()?.accountId || accountId;
        } catch (error) {
            if (error.message === "ACCOUNT_ID_TAKEN") continue;
            throw error;
        }
    }

    throw new Error("Could not generate a unique Account ID. Try again.");
}

/* ==============================================
   PROFILE
============================================== */

async function getProfile(uid) {
    const snap = await getDoc(doc(db, "userProfiles", uid));
    return snap.exists() ? { uid: snap.id, ...snap.data() } : null;
}

async function ensureProfile(user) {
    const ref = doc(db, "userProfiles", user.uid);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
        await setDoc(ref, {
            uid: user.uid,
            displayName: user.displayName ||
                user.email?.split("@")[0] || "Learner",
            email: user.email || "",
            following: [],
            createdAt: serverTimestamp()
        });
    } else {
        const data = snap.data();
        const patch = {};

        if (!Array.isArray(data.following)) patch.following = [];
        if (!data.displayName) {
            patch.displayName = user.displayName ||
                user.email?.split("@")[0] || "Learner";
        }
        if (!data.email && user.email) patch.email = user.email;

        if (Object.keys(patch).length) await updateDoc(ref, patch);
    }

    return ensureAccountId(user);
}

function renderProfile(profile, user = null) {
    viewedProfile = profile;
    viewedUid = profile.uid;
    isOwner = Boolean(currentUser && currentUser.uid === profile.uid);

    const name = displayName(profile);
    el.name.textContent = name;
    el.email.textContent = isOwner ? (user?.email || profile.email || "") : "";
    el.accountId.textContent = profile.accountId || "Not assigned";
    el.avatar.textContent = name.charAt(0).toUpperCase();

    $("#editNameButton").hidden = !isOwner;
    $("#copyUserId").hidden = !isOwner;
    $("#settingsButton").hidden = !isOwner;
    $("#loginButton").hidden = Boolean(currentUser);

    el.publicFollow.hidden = isOwner || !currentUser;
    el.publicFollow.textContent = followingIds.includes(profile.uid)
        ? "Following" : "Follow";

    $("#showFollowing").hidden = !isOwner;
    $("#showFollowers").hidden = !isOwner;

    if (!isOwner) {
        $("#noteForm").hidden = true;
        $("#collectionSection").querySelector("#createCollectionButton").hidden = true;
        $("#notesTabs").hidden = true;
        currentTab = "uploaded";
    } else {
        $("#noteForm").hidden = false;
        $("#collectionSection").querySelector("#createCollectionButton").hidden = false;
        $("#notesTabs").hidden = false;
    }
}

async function loadViewedProfile(uid) {
    const profile = await getProfile(uid);
    if (!profile) throw new Error("PROFILE_NOT_FOUND");

    renderProfile(profile, currentUser);
    await loadPublicNotes(uid);
    await loadCollections(uid);
    await refreshViewedCounts(uid);
}

async function editDisplayName() {
    if (!currentUser || !isOwner) return;

    const answer = prompt("Enter your display name:", el.name.textContent);
    if (answer === null) return;

    const name = answer.trim();
    if (!name || name.length > 60) {
        alert("Name must contain 1–60 characters.");
        return;
    }

    try {
        await updateProfile(currentUser, { displayName: name });
        await updateDoc(doc(db, "userProfiles", currentUser.uid), {
            displayName: name,
            updatedAt: serverTimestamp()
        });

        el.name.textContent = name;
        el.avatar.textContent = name.charAt(0).toUpperCase();
        message(el.profileMessage, "Profile updated.");
    } catch (error) {
        console.error(error);
        message(el.profileMessage, error.message, true);
    }
}

$("#editNameButton")?.addEventListener("click", editDisplayName);
$("#settingsEditName")?.addEventListener("click", editDisplayName);

/* ==============================================
   SEARCH BY ZNIO ACCOUNT ID
============================================== */

async function findByAccountId(value) {
    const id = accountIdFormat(value);

    if (!/^ZNIO-\d{6}$/.test(id)) {
        throw new Error("Enter a valid ID, e.g. ZNIO-482731");
    }

    const reservation = await getDoc(doc(db, "accountIds", id));
    if (!reservation.exists()) return null;

    return getProfile(reservation.data().uid);
}

function renderFoundAccount(profile) {
    if (!profile) return;

    const mine = profile.uid === currentUser?.uid;
    const following = followingIds.includes(profile.uid);

    el.followResult.innerHTML = `
        <article class="follow-result-card">
            <div class="mini-avatar">${escapeHTML(displayName(profile).charAt(0).toUpperCase())}</div>
            <div class="found-account-details">
                <strong>${escapeHTML(displayName(profile))}</strong>
                <p class="muted">${escapeHTML(profile.accountId || "")}</p>
            </div>
            <div class="found-actions">
                <button class="text-button" type="button" data-open-profile="${escapeHTML(profile.uid)}">
                    View Profile
                </button>
                ${mine ? "" : `
                    <button class="primary-button" type="button" id="searchFollowButton">
                        ${following ? "Unfollow" : "Follow"}
                    </button>
                `}
            </div>
        </article>
    `;

    $("#searchFollowButton")?.addEventListener("click", async e => {
        e.currentTarget.disabled = true;
        try {
            await toggleFollow(profile.uid);
            renderFoundAccount(profile);
        } catch (error) {
            alert(error.message);
        }
    });

    el.followResult.querySelector("[data-open-profile]")?.addEventListener("click", () => {
        location.href = `profile.html?user=${encodeURIComponent(profile.uid)}`;
    });
}

el.followForm?.addEventListener("submit", async e => {
    e.preventDefault();
    if (!currentUser) {
        message(el.followResult, "Please log in first.", true);
        return;
    }

    el.followResult.textContent = "Searching...";

    try {
        const profile = await findByAccountId(el.followInput.value);
        if (!profile) {
            el.followResult.textContent = "Account not found.";
            return;
        }
        renderFoundAccount(profile);
    } catch (error) {
        el.followResult.textContent = error.message || "Search failed.";
    }
});

$("#searchToggle")?.addEventListener("click", () => {
    el.searchPanel.hidden = !el.searchPanel.hidden;
    if (!el.searchPanel.hidden) el.followInput.focus();
    else el.followResult.innerHTML = "";
});

document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
        el.searchPanel.hidden = true;
        el.notificationPanel.hidden = true;
    }
});

/* ==============================================
   FOLLOW + FOLLOW NOTIFICATION
============================================== */

async function createNotification(recipientId, data) {
    if (!recipientId || recipientId === currentUser?.uid) return;

    await addDoc(collection(db, "notifications"), {
        recipientId,
        actorId: currentUser.uid,
        actorName: el.name.textContent || "Learner",
        ...data,
        read: false,
        createdAt: serverTimestamp()
    });
}

async function toggleFollow(targetUid) {
    if (!currentUser || targetUid === currentUser.uid) return;

    const ownRef = doc(db, "userProfiles", currentUser.uid);
    const targetRef = doc(db, "userProfiles", targetUid);
    const wasFollowing = followingIds.includes(targetUid);

    if (wasFollowing) {
        await updateDoc(ownRef, {
            following: arrayRemove(targetUid)
        });
        followingIds = followingIds.filter(id => id !== targetUid);
    } else {
        await updateDoc(ownRef, {
            following: arrayUnion(targetUid)
        });
        followingIds = [...new Set([...followingIds, targetUid])];

        await createNotification(targetUid, {
            type: "follow",
            text: `${el.name.textContent} started following you.`
        });
    }

    if (viewedProfile?.uid === targetUid) {
        el.publicFollow.textContent = followingIds.includes(targetUid)
            ? "Following" : "Follow";
    }

    await refreshViewedCounts(viewedUid);
    return !wasFollowing;
}

el.publicFollow?.addEventListener("click", async () => {
    try {
        await toggleFollow(viewedUid);
    } catch (error) {
        alert("Could not update Follow. Check Firestore Rules.");
        console.error(error);
    }
});

async function refreshViewedCounts(uid) {
    if (!uid) return;

    try {
        const profile = await getProfile(uid);
        if (!profile) return;

        const followers = await getDocs(query(
            collection(db, "userProfiles"),
            where("following", "array-contains", uid)
        ));

        if (viewedUid !== uid) return;

        el.followers.textContent = followers.size;
        el.following.textContent = (profile.following || []).length;
    } catch (error) {
        console.error("Follow counts:", error);
    }
}

/* ==============================================
   FOLLOWERS / FOLLOWING
============================================== */

async function openPeople(type) {
    if (!currentUser || !isOwner) return;

    el.peopleSection.hidden = false;
    el.peopleTitle.textContent = type === "followers" ? "Followers" : "Following";
    el.peopleList.innerHTML = '<p class="muted">Loading...</p>';

    try {
        let profiles = [];

        if (type === "following") {
            profiles = await Promise.all(followingIds.map(getProfile));
        } else {
            const snap = await getDocs(query(
                collection(db, "userProfiles"),
                where("following", "array-contains", currentUser.uid)
            ));
            profiles = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
        }

        el.peopleList.innerHTML = profiles.filter(Boolean).map(p => `
            <article class="follow-person-row">
                <div>
                    <strong>${escapeHTML(displayName(p))}</strong>
                    <p class="muted">${escapeHTML(p.accountId || "")}</p>
                </div>
                <button class="text-button" type="button"
                        data-view-person="${escapeHTML(p.uid)}">View</button>
            </article>
        `).join("") || '<p class="muted">No accounts to show.</p>';

        el.peopleList.querySelectorAll("[data-view-person]").forEach(btn => {
            btn.addEventListener("click", () => {
                location.href = `profile.html?user=${encodeURIComponent(btn.dataset.viewPerson)}`;
            });
        });
    } catch (error) {
        console.error(error);
        el.peopleList.textContent = "Unable to load accounts.";
    }
}

$("#showFollowers")?.addEventListener("click", () => openPeople("followers"));
$("#showFollowing")?.addEventListener("click", () => openPeople("following"));
$("#closePeople")?.addEventListener("click", () => {
    el.peopleSection.hidden = true;
});

/* ==============================================
   COLLECTIONS
   userProfiles/{uid}/collections/{collectionId}
============================================== */

async function loadCollections(uid) {
    const snap = await getDocs(collection(db, "userProfiles", uid, "collections"));

    if (viewedUid !== uid) return;

    collectionsList = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    el.collectionList.innerHTML = collectionsList.map(c => `
        <article class="collection-card">
            <button class="collection-open" type="button"
                    data-collection-id="${escapeHTML(c.id)}">
                <span class="collection-symbol">▤</span>
                <strong>${escapeHTML(c.name)}</strong>
                <small>Open collection</small>
            </button>
            ${isOwner ? `
                <button class="collection-delete" type="button"
                        data-delete-collection="${escapeHTML(c.id)}"
                        aria-label="Delete collection">✕</button>
            ` : ""}
        </article>
    `).join("");

    el.collectionEmpty.hidden = collectionsList.length > 0;

    if (isOwner) {
        el.noteCollection.innerHTML =
            '<option value="">No collection</option>' +
            collectionsList.map(c =>
                `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`
            ).join("");
    }
}

$("#createCollectionButton")?.addEventListener("click", () => {
    el.collectionName.value = "";
    el.collectionDialog.showModal();
});

document.querySelectorAll("[data-close-dialog]").forEach(btn => {
    btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.closeDialog)?.close();
    });
});

el.collectionForm?.addEventListener("submit", async e => {
    e.preventDefault();
    if (!currentUser || !isOwner) return;

    const name = el.collectionName.value.trim();
    if (!name || name.length > 50) return;

    try {
        await addDoc(collection(db, "userProfiles", currentUser.uid, "collections"), {
            name,
            ownerId: currentUser.uid,
            createdAt: serverTimestamp()
        });

        el.collectionDialog.close();
        message(el.profileMessage, "Collection created.");
        await loadCollections(currentUser.uid);
    } catch (error) {
        console.error(error);
        message(el.collectionMessage, "Could not create collection.", true);
    }
});

el.collectionList?.addEventListener("click", async e => {
    const open = e.target.closest("[data-collection-id]");
    const del = e.target.closest("[data-delete-collection]");

    if (del && isOwner) {
        const id = del.dataset.deleteCollection;
        const item = collectionsList.find(c => c.id === id);
        if (!confirm(`Delete collection "${item?.name || ""}"? Notes will remain.`)) return;

        try {
            await deleteDoc(doc(db, "userProfiles", currentUser.uid, "collections", id));
            await loadCollections(currentUser.uid);
        } catch (error) {
            alert("Could not delete collection.");
        }
        return;
    }

    if (open) {
        selectedCollectionId = open.dataset.collectionId;
        const collectionItem = collectionsList.find(c => c.id === selectedCollectionId);
        currentTab = "uploaded";
        document.querySelectorAll(".notes-tab").forEach(t =>
            t.classList.toggle("active", t.dataset.tab === "uploaded")
        );

        const snap = await getDocs(query(
            collection(db, "studyNotes"),
            where("authorId", "==", viewedUid),
            where("collectionId", "==", selectedCollectionId)
        ));

        allNotes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        el.notesHeading.textContent = collectionItem?.name || "Collection";
        renderNotes();
        document.querySelector(".notes-heading").scrollIntoView({ behavior: "smooth" });
    }
});

/* ==============================================
   SAVED NOTES
============================================== */

function savedKey() {
    return currentUser ? `zunioSavedNotes_${currentUser.uid}` : null;
}

function normalizeSavedIds(value) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.map(v =>
        typeof v === "string" ? v : v?.id
    ).filter(v => typeof v === "string" && v))];
}

function getSavedIds() {
    const key = savedKey();
    if (!key) return [];

    try {
        const raw = localStorage.getItem(key);
        if (raw !== null) return normalizeSavedIds(JSON.parse(raw));

        const legacy = normalizeSavedIds(JSON.parse(
            localStorage.getItem(LEGACY_SAVED_KEY) || "[]"
        ));

        if (legacy.length) localStorage.setItem(key, JSON.stringify(legacy));
        return legacy;
    } catch {
        return [];
    }
}

function isSaved(id) {
    return getSavedIds().includes(id);
}

function toggleSaved(id) {
    const key = savedKey();
    if (!key) return false;

    const ids = getSavedIds();
    const exists = ids.includes(id);
    const next = exists ? ids.filter(x => x !== id) : [...ids, id];

    localStorage.setItem(key, JSON.stringify(next));
    return !exists;
}

async function loadSavedNotes() {
    if (!currentUser) return;

    const uid = currentUser.uid;
    const version = ++savedLoadVersion;
    const ids = getSavedIds();

    const result = await Promise.all(ids.map(async id => {
        try {
            const snap = await getDoc(doc(db, "studyNotes", id));
            return snap.exists() ? { id: snap.id, ...snap.data() } : null;
        } catch {
            return null;
        }
    }));

    if (currentUser?.uid !== uid || version !== savedLoadVersion) return;

    savedNotes = result.filter(Boolean);
    localStorage.setItem(
        `zunioSavedNotes_${uid}`,
        JSON.stringify(savedNotes.map(n => n.id))
    );

    renderNotes();
}

/* ==============================================
   NOTES
============================================== */

function formatDate(timestamp) {
    if (!timestamp?.toDate) return "Just now";
    return timestamp.toDate().toLocaleDateString(undefined, {
        year: "numeric", month: "short", day: "numeric"
    });
}

function renderNote(note) {
    const owner = currentUser?.uid === note.authorId;

    return `
        <article class="note-card">
            <h3>${escapeHTML(note.title || "Untitled note")}</h3>
            <div class="note-content">${escapeHTML(note.content || "")}</div>
            <p class="note-meta">
                By ${escapeHTML(note.authorName || "Learner")}
                · ${formatDate(note.createdAt)}
                ${note.collectionName ? `· ${escapeHTML(note.collectionName)}` : ""}
            </p>
            <div class="note-actions">
                ${currentUser ? `
                    <button type="button" data-note-action="save"
                            data-note-id="${escapeHTML(note.id)}">
                        ${isSaved(note.id) ? "★ Saved" : "☆ Save"}
                    </button>
                    <button type="button" data-note-action="share"
                            data-note-id="${escapeHTML(note.id)}">Share</button>
                ` : ""}
                ${owner ? `
                    <button type="button" data-note-action="delete"
                            data-note-id="${escapeHTML(note.id)}">Delete</button>
                ` : ""}
            </div>
        </article>
    `;
}

function renderNotes() {
    if (!el.notesList) return;

    let notes = currentTab === "saved" ? savedNotes : allNotes;

    notes = [...notes].sort((a, b) =>
        (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
    );

    el.notesList.innerHTML = notes.map(renderNote).join("");
    el.notesEmpty.hidden = notes.length > 0;
    el.notesEmpty.textContent = currentTab === "saved"
        ? "You haven't saved any notes yet."
        : "No notes to show yet.";

    if (isOwner) el.notesCount.textContent = allNotes.length;
}

async function loadPublicNotes(uid) {
    const snap = await getDocs(query(
        collection(db, "studyNotes"),
        where("authorId", "==", uid)
    ));

    if (viewedUid !== uid) return;

    allNotes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (isOwner) el.notesCount.textContent = allNotes.length;
    renderNotes();
}

function listenToOwnNotes(user) {
    const q = query(
        collection(db, "studyNotes"),
        where("authorId", "==", user.uid)
    );

    const unsub = onSnapshot(q, async snap => {
        if (currentUser?.uid !== user.uid || viewedUid !== user.uid) return;

        const fresh = snap.docs.map(d => ({ id: d.id, ...d.data() }));

        // Notify the author about new likes on their notes.
        for (const note of fresh) {
            const previous = knownNoteLikes.get(note.id);
            const likes = Array.isArray(note.likedBy) ? note.likedBy : [];

            if (previous) {
                const newLikes = likes.filter(id => !previous.includes(id));
                for (const actorId of newLikes) {
                    if (actorId === user.uid) continue;
                    await addActivityNotification(actorId, {
                        type: "note_like",
                        text: `${note.title || "Your note"} received a new like.`
                    });
                }
            }

            knownNoteLikes.set(note.id, likes);
        }

        allNotes = fresh;
        renderNotes();
    }, error => {
        console.error(error);
        message(el.notesMessage, "Could not load notes. Check Firestore Rules.", true);
    });

    unsubscribers.push(unsub);
}

async function addActivityNotification(actorId, info) {
    try {
        const actor = await getProfile(actorId);
        if (!actor) return;

        await addDoc(collection(db, "notifications"), {
            recipientId: currentUser.uid,
            actorId,
            actorName: displayName(actor),
            ...info,
            read: false,
            createdAt: serverTimestamp()
        });
    } catch (error) {
        console.warn("Activity notification:", error);
    }
}

el.noteForm?.addEventListener("submit", async e => {
    e.preventDefault();

    if (!currentUser || !isOwner) {
        message(el.formMessage, "Please log in to publish a note.", true);
        return;
    }

    const title = el.noteTitle.value.trim();
    const content = el.noteContent.value.trim();
    const collectionId = el.noteCollection.value;
    const selected = collectionsList.find(c => c.id === collectionId);

    if (!title || !content) {
        message(el.formMessage, "Enter both a title and content.", true);
        return;
    }

    el.publish.disabled = true;
    el.publish.textContent = "Publishing...";

    try {
        await addDoc(collection(db, "studyNotes"), {
            title,
            content,
            authorId: currentUser.uid,
            authorName: el.name.textContent,
            authorEmail: currentUser.email || "",
            shared: true,
            collectionId: collectionId || "",
            collectionName: selected?.name || "",
            likedBy: [],
            createdAt: serverTimestamp()
        });

        // Notify each follower that this account published a note.
        const followerSnap = await getDocs(query(
            collection(db, "userProfiles"),
            where("following", "array-contains", currentUser.uid)
        ));

        await Promise.all(followerSnap.docs.map(d =>
            addDoc(collection(db, "notifications"), {
                recipientId: d.id,
                actorId: currentUser.uid,
                actorName: el.name.textContent,
                type: "new_note",
                text: `${el.name.textContent} published a new note: ${title}`,
                read: false,
                createdAt: serverTimestamp()
            })
        ));

        el.noteForm.reset();
        message(el.formMessage, "Your note has been published.");
    } catch (error) {
        console.error(error);
        message(el.formMessage, "Unable to publish note. Check Firestore Rules.", true);
    } finally {
        el.publish.disabled = false;
        el.publish.textContent = "Publish Note";
    }
});

el.notesList?.addEventListener("click", async e => {
    const btn = e.target.closest("[data-note-action]");
    if (!btn || !currentUser) return;

    const id = btn.dataset.noteId;
    const action = btn.dataset.noteAction;
    const note = [...allNotes, ...savedNotes].find(n => n.id === id);

    if (action === "save") {
        const saved = toggleSaved(id);
        renderNotes();
        if (currentTab === "saved") await loadSavedNotes();
        message(el.notesMessage, saved ? "Note saved." : "Note removed from Saved Notes.");
    }

    if (action === "share" && note) {
        const content = `${note.title || ""}\n\n${note.content || ""}`;
        try {
            await navigator.clipboard.writeText(content);
            alert("Note copied. You can share it.");
        } catch {
            prompt("Copy your note:", content);
        }
    }

    if (action === "delete" && note?.authorId === currentUser.uid) {
        if (!confirm("Delete this note permanently?")) return;

        try {
            await deleteDoc(doc(db, "studyNotes", id));
            const key = savedKey();
            localStorage.setItem(key, JSON.stringify(getSavedIds().filter(x => x !== id)));
            await loadSavedNotes();
            message(el.notesMessage, "Note deleted.");
        } catch (error) {
            console.error(error);
            message(el.notesMessage, "Unable to delete note.", true);
        }
    }
});

/* ==============================================
   TABS
============================================== */

document.querySelectorAll(".notes-tab").forEach(btn => {
    btn.addEventListener("click", async () => {
        selectedCollectionId = null;
        currentTab = btn.dataset.tab;

        document.querySelectorAll(".notes-tab").forEach(tab =>
            tab.classList.toggle("active", tab === btn)
        );

        if (currentTab === "saved") await loadSavedNotes();
        else await loadPublicNotes(viewedUid);

        el.notesHeading.textContent = isOwner
            ? (currentTab === "saved" ? "Saved Notes" : "My Notes")
            : `${displayName(viewedProfile)}'s Notes`;
    });
});

/* ==============================================
   NOTIFICATIONS
============================================== */

function renderNotifications() {
    const unread = notificationItems.filter(n => !n.read).length;

    el.notificationBadge.hidden = unread === 0;
    el.notificationBadge.textContent = unread > 99 ? "99+" : unread;

    if (!notificationItems.length) {
        el.notificationList.innerHTML =
            '<p class="muted notification-empty">No notifications yet.</p>';
        return;
    }

    el.notificationList.innerHTML = notificationItems.map(n => `
        <article class="notification-item ${n.read ? "" : "unread"}"
                 data-notification-id="${escapeHTML(n.id)}">
            <span class="notification-dot"></span>
            <div>
                <strong>${escapeHTML(n.actorName || "Zunio")}</strong>
                <p>${escapeHTML(n.text || "New activity")}</p>
                <small>${formatDate(n.createdAt)}</small>
            </div>
        </article>
    `).join("");
}

function listenNotifications(user) {
    const q = query(
        collection(db, "notifications"),
        where("recipientId", "==", user.uid),
        orderBy("createdAt", "desc"),
        limit(50)
    );

    const unsub = onSnapshot(q, snap => {
        if (currentUser?.uid !== user.uid) return;

        notificationItems = snap.docs.map(d => ({
            id: d.id,
            ...d.data()
        }));

        renderNotifications();
    }, error => {
        console.error("Notifications:", error);
        el.notificationList.textContent = "Unable to load notifications.";
    });

    unsubscribers.push(unsub);
}

$("#notificationButton")?.addEventListener("click", () => {
    el.notificationPanel.hidden = !el.notificationPanel.hidden;
});

el.notificationList?.addEventListener("click", async e => {
    const item = e.target.closest("[data-notification-id]");
    if (!item || !currentUser) return;

    const notification = notificationItems.find(n => n.id === item.dataset.notificationId);
    if (!notification) return;

    if (!notification.read) {
        await updateDoc(doc(db, "notifications", notification.id), {
            read: true
        });
    }

    if (notification.actorId) {
        location.href = `profile.html?user=${encodeURIComponent(notification.actorId)}`;
    }
});

$("#markAllRead")?.addEventListener("click", async () => {
    if (!currentUser) return;

    const unread = notificationItems.filter(n => !n.read);
    const batch = writeBatch(db);

    unread.forEach(n => {
        batch.update(doc(db, "notifications", n.id), { read: true });
    });

    try {
        await batch.commit();
    } catch (error) {
        console.error(error);
        alert("Could not mark notifications as read.");
    }
});

/* ==============================================
   SETTINGS
============================================== */

$("#settingsButton")?.addEventListener("click", () => el.settings?.showModal());
$("#closeSettings")?.addEventListener("click", () => el.settings?.close());

$("#settingsCommunity")?.addEventListener("click", () => {
    location.href = "community.html";
});

$("#changePasswordButton")?.addEventListener("click", async () => {
    if (!currentUser?.email) {
        message(el.settingsMessage, "No email address available.", true);
        return;
    }

    try {
        await sendPasswordResetEmail(auth, currentUser.email);
        message(el.settingsMessage, "Password reset email sent.");
    } catch (error) {
        message(el.settingsMessage, error.message, true);
    }
});

$("#logoutButton")?.addEventListener("click", async () => {
    try {
        await signOut(auth);
        el.settings?.close();
        // Remain on Profile. No redirect.
    } catch (error) {
        message(el.settingsMessage, "Logout failed.", true);
    }
});

$("#deleteAccountButton")?.addEventListener("click", async () => {
    if (!currentUser) return;
    if (!confirm("Delete your account permanently? This cannot be undone.")) return;

    try {
        const user = currentUser;
        const uid = user.uid;

        const notes = await getDocs(query(
            collection(db, "studyNotes"),
            where("authorId", "==", uid)
        ));

        for (const n of notes.docs) await deleteDoc(n.ref);

        const profile = await getProfile(uid);
        if (profile?.accountId) {
            await deleteDoc(doc(db, "accountIds", profile.accountId));
        }

        const collectionsSnap = await getDocs(
            collection(db, "userProfiles", uid, "collections")
        );
        for (const c of collectionsSnap.docs) await deleteDoc(c.ref);

        const notificationsSnap = await getDocs(query(
            collection(db, "notifications"),
            where("recipientId", "==", uid)
        ));
        for (const n of notificationsSnap.docs) await deleteDoc(n.ref);

        await deleteDoc(doc(db, "userProfiles", uid));
        localStorage.removeItem(`zunioSavedNotes_${uid}`);
        await deleteUser(user);

        el.settings?.close();
    } catch (error) {
        console.error(error);
        message(
            el.settingsMessage,
            error.code === "auth/requires-recent-login"
                ? "Please log in again before deleting your account."
                : (error.message || "Unable to delete account."),
            true
        );
    }
});

$("#copyUserId")?.addEventListener("click", async () => {
    const id = viewedProfile?.accountId;
    if (!id) return;

    try {
        await navigator.clipboard.writeText(id);
        message(el.profileMessage, "Account ID copied.");
    } catch {
        prompt("Copy Account ID:", id);
    }
});

/* ==============================================
   AUTH
============================================== */

onAuthStateChanged(auth, async user => {
    stopListeners();
    currentUser = user;
    savedLoadVersion++;

    allNotes = [];
    savedNotes = [];
    followingIds = [];
    collectionsList = [];
    notificationItems = [];
    knownNoteLikes.clear();

    const params = new URLSearchParams(location.search);
    const requestedUid = params.get("user");

    if (!user) {
        el.login.hidden = false;
        $("#settingsButton").hidden = true;
        $("#notificationButton").hidden = true;
        $("#searchToggle").hidden = true;
        el.publicFollow.hidden = true;

        if (requestedUid) {
            try {
                await loadViewedProfile(requestedUid);
            } catch {
                el.name.textContent = "Profile not found";
                el.accountId.textContent = "";
            }
        } else {
            el.name.textContent = "Welcome to Zunio";
            el.email.textContent = "";
            el.accountId.textContent = "Not logged in";
            el.avatar.textContent = "Z";
            el.notesList.innerHTML = "";
            el.notesEmpty.hidden = false;
            el.notesEmpty.textContent = "Log in to view your notes.";
        }

        return;
    }

    el.login.hidden = true;
    $("#notificationButton").hidden = false;
    $("#searchToggle").hidden = false;
    $("#settingsButton").hidden = false;

    try {
        await ensureProfile(user);
        if (currentUser?.uid !== user.uid) return;

        const ownProfile = await getProfile(user.uid);
        followingIds = ownProfile?.following || [];

        const targetUid = requestedUid || user.uid;
        await loadViewedProfile(targetUid);

        if (currentUser?.uid !== user.uid) return;

        if (targetUid === user.uid) {
            listenToOwnNotes(user);
            listenNotifications(user);

            const ownProfileUnsub = onSnapshot(
                doc(db, "userProfiles", user.uid),
                snap => {
                    if (!snap.exists() || currentUser?.uid !== user.uid) return;
                    followingIds = snap.data().following || [];
                    el.following.textContent = followingIds.length;
                }
            );
            unsubscribers.push(ownProfileUnsub);

            const followerUnsub = onSnapshot(query(
                collection(db, "userProfiles"),
                where("following", "array-contains", user.uid)
            ), snap => {
                if (currentUser?.uid === user.uid) {
                    el.followers.textContent = snap.size;
                }
            });
            unsubscribers.push(followerUnsub);
        }
    } catch (error) {
        console.error("Profile initialization:", error);
        message(
            el.profileMessage,
            "Could not load profile. Check Firebase and Firestore Rules.",
            true
        );
    }
});
