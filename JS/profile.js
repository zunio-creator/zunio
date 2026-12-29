/* ==============================================
   ZUNIO PROFILE
   GitHub Folder Avatars
   Profile + Follow + Connections
   Collections + Notes + Saved Notes
============================================== */

import { auth } from "./firebase-config.js";

import {
    onAuthStateChanged,
    updateProfile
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
    runTransaction
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

const db = getFirestore(auth.app);
const $ = selector => document.querySelector(selector);

const LEGACY_SAVED_KEY = "zunioSavedNotes";
const THEME_KEY = "zunioTheme";

/* ==============================================
   GITHUB AVATAR FILES
============================================== */

const AVATAR_FOLDER = "../images/avatars/";

const AVATAR_FILES = [
    "Boy Avater.webp",
    "Girl Avater.webp",
    "Christmas boy avater.webp",
    "Christmas girl avater.webp",
    "Myanmar traditional boy.webp",
    "Myanmar traditional girl.webp"
];

function getAvatarList() {
    return AVATAR_FILES.map((file, index) => ({
        id: file,
        name: `Avatar ${index + 1}`,
        imageUrl: AVATAR_FOLDER + file
    }));
}

/* ==============================================
   ELEMENTS
============================================== */

const el = {
    avatar: $("#profileAvatar"),
    name: $("#profileName"),
    email: $("#profileEmail"),
    accountId: $("#userId"),
    studyLevel: $("#studyLevel"),
    followers: $("#followersCount"),
    following: $("#followingCount"),
    notesCount: $("#notesCount"),
    profileMessage: $("#profileMessage"),

    profileContent: $("#profileContent"),

    notesList: $("#myNotesList"),
    notesEmpty: $("#myNotesEmpty"),
    notesMessage: $("#myNotesMessage"),
    notesHeading: $("#notesHeading"),
    notesTabs: $("#notesTabs"),

    collectionList: $("#collectionList"),
    collectionPreview: $("#collectionPreview"),
    collectionEmpty: $("#collectionEmpty"),

    peopleSection: $("#peopleSection"),
    followersList: $("#followersList"),
    followingList: $("#followingList"),
    peopleFollowersCount: $("#peopleFollowersCount"),
    peopleFollowingCount: $("#peopleFollowingCount"),

    editDialog: $("#editProfileDialog"),
    editForm: $("#editProfileForm"),
    editName: $("#editDisplayName"),
    editStudyLevel: $("#editStudyLevel"),
    editMessage: $("#editProfileMessage"),
    avatarPreview: $("#avatarPreview"),

    avatarDialog: $("#avatarDialog"),
    avatarGallery: $("#avatarGallery"),
    avatarMessage: $("#avatarMessage"),

    collectionDialog: $("#collectionDialog"),
    collectionForm: $("#collectionForm"),
    collectionName: $("#collectionName"),
    collectionMessage: $("#collectionMessage"),

    publicFollow: $("#publicFollowButton")
};

/* ==============================================
   STATE
============================================== */

let currentUser = null;
let viewedUid = null;
let viewedProfile = null;
let isOwner = false;

let currentTab = "uploaded";
let selectedCollectionId = null;
let selectedAvatar = null;

let allNotes = [];
let savedNotes = [];
let followingIds = [];
let collectionsList = [];
let avatarList = [];

let unsubscribers = [];
let savedLoadVersion = 0;
let peopleLoadVersion = 0;

/* ==============================================
   LISTENER MANAGEMENT
============================================== */

function stopListeners() {
    unsubscribers.forEach(unsubscribe => {
        try {
            unsubscribe();
        } catch {}
    });

    unsubscribers = [];
}

/* ==============================================
   HELPERS
============================================== */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function showMessage(node, text, error = false) {
    if (!node) return;

    node.textContent = text;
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
        ? theme
        : "system";

    const resolved = value === "system"
        ? (
            matchMedia("(prefers-color-scheme: dark)").matches
                ? "dark"
                : "light"
        )
        : value;

    document.documentElement.dataset.theme = resolved;
}

applyTheme(localStorage.getItem(THEME_KEY) || "system");

/* ==============================================
   ACCOUNT ID
============================================== */

function randomAccountId() {
    const number =
        crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;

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

                if (
                    profileSnap.exists() &&
                    profileSnap.data().accountId
                ) {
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
                        user.email?.split("@")[0] ||
                        "Learner",
                    email: user.email || "",
                    following: [],
                    createdAt: serverTimestamp()
                }, { merge: true });
            });

            const latest = await getDoc(profileRef);

            return latest.data()?.accountId || accountId;

        } catch (error) {
            if (error.message === "ACCOUNT_ID_TAKEN") {
                continue;
            }

            throw error;
        }
    }

    throw new Error("Could not generate a unique Account ID.");
}

/* ==============================================
   PROFILE DATA
============================================== */

async function getProfile(uid) {
    const snap = await getDoc(doc(db, "userProfiles", uid));

    return snap.exists()
        ? { uid: snap.id, ...snap.data() }
        : null;
}

async function ensureProfile(user) {
    const ref = doc(db, "userProfiles", user.uid);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
        await setDoc(ref, {
            uid: user.uid,
            displayName: user.displayName ||
                user.email?.split("@")[0] ||
                "Learner",
            email: user.email || "",
            following: [],
            studyLevel: "",
            avatarId: "",
            avatarUrl: "",
            createdAt: serverTimestamp()
        });

    } else {
        const data = snap.data();
        const patch = {};

        if (!Array.isArray(data.following)) {
            patch.following = [];
        }

        if (!data.displayName) {
            patch.displayName = user.displayName ||
                user.email?.split("@")[0] ||
                "Learner";
        }

        if (!data.email && user.email) {
            patch.email = user.email;
        }

        if (typeof data.studyLevel !== "string") {
            patch.studyLevel = "";
        }

        if (typeof data.avatarUrl !== "string") {
            patch.avatarUrl = "";
        }

        if (typeof data.avatarId !== "string") {
            patch.avatarId = "";
        }

        if (Object.keys(patch).length) {
            await updateDoc(ref, patch);
        }
    }

    return ensureAccountId(user);
}

/* ==============================================
   AVATAR RENDER
============================================== */

function renderAvatar(node, profile = {}) {
    if (!node) return;

    const url = profile.avatarUrl || "";

    if (url) {
        node.innerHTML = `
            <img src="${escapeHTML(url)}" alt="Profile avatar">
        `;

        const img = node.querySelector("img");

        img.onerror = () => {
            node.textContent =
                displayName(profile).charAt(0).toUpperCase();
        };

    } else {
        node.textContent =
            displayName(profile).charAt(0).toUpperCase();
    }
}

/* ==============================================
   PROFILE RENDER
============================================== */

function updateFollowButton() {
    if (!el.publicFollow || !viewedProfile) return;

    const following = followingIds.includes(viewedUid);

    el.publicFollow.hidden = isOwner || !currentUser;

    el.publicFollow.textContent = following
        ? "Following"
        : "Follow";

    el.publicFollow.classList.toggle(
        "following-button",
        following
    );
}

function renderProfile(profile, user = null) {
    viewedProfile = profile;
    viewedUid = profile.uid;

    isOwner = Boolean(
        currentUser &&
        currentUser.uid === profile.uid
    );

    el.name.textContent = displayName(profile);

    el.email.textContent = isOwner
        ? (user?.email || profile.email || "")
        : "";

    el.accountId.textContent =
        profile.accountId || "Not assigned";

    el.studyLevel.textContent =
        profile.studyLevel || "Not set";

    renderAvatar(el.avatar, profile);

    $("#editNameButton").hidden = !isOwner;
    $("#copyUserId").hidden = !isOwner;

    $("#showFollowers").hidden = !isOwner;
    $("#showFollowing").hidden = !isOwner;

    $("#createCollectionButton").hidden = !isOwner;
    $("#notesTabs").hidden = !isOwner;

    updateFollowButton();
}

/* ==============================================
   PROFILE EDIT
============================================== */

$("#editNameButton")?.addEventListener("click", () => {
    if (!currentUser || !isOwner) return;

    el.editName.value = displayName(viewedProfile);
    el.editStudyLevel.value =
        viewedProfile.studyLevel || "";

    renderAvatar(el.avatarPreview, viewedProfile);

    el.editDialog.showModal();
});

el.editForm?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !isOwner) return;

    const name = el.editName.value.trim();
    const studyLevel = el.editStudyLevel.value.trim();

    if (!name || name.length > 60) {
        showMessage(
            el.editMessage,
            "Name must contain 1–60 characters.",
            true
        );
        return;
    }

    try {
        await updateProfile(currentUser, {
            displayName: name
        });

        await updateDoc(
            doc(db, "userProfiles", currentUser.uid),
            {
                displayName: name,
                studyLevel,
                updatedAt: serverTimestamp()
            }
        );

        viewedProfile = {
            ...viewedProfile,
            displayName: name,
            studyLevel
        };

        renderProfile(viewedProfile, currentUser);

        el.editDialog.close();

        showMessage(
            el.profileMessage,
            "Profile updated."
        );

    } catch (error) {
        console.error(error);

        showMessage(
            el.editMessage,
            error.message,
            true
        );
    }
});

/* ==============================================
   GITHUB AVATAR LIBRARY
============================================== */

async function loadAvatarLibrary() {
    if (!el.avatarGallery) return;

    el.avatarGallery.innerHTML =
        '<p class="muted">Loading avatars...</p>';

    avatarList = getAvatarList();

    renderAvatarGallery();

    const images = el.avatarGallery.querySelectorAll("img");

    images.forEach(img => {
        img.onerror = () => {
            img.closest(".avatar-option")?.remove();
        };
    });
}

function renderAvatarGallery() {
    if (!el.avatarGallery) return;

    el.avatarGallery.innerHTML = avatarList.map(avatar => `
        <button type="button"
                class="avatar-option ${
                    selectedAvatar?.id === avatar.id
                        ? "selected"
                        : ""
                }"
                data-avatar-id="${escapeHTML(avatar.id)}">

            <img src="${escapeHTML(avatar.imageUrl)}"
                 alt="${escapeHTML(avatar.name)}"
                 loading="lazy">

            <span>${escapeHTML(avatar.name)}</span>
        </button>
    `).join("");
}

/* Open Avatar Gallery */

$("#chooseAvatarButton")?.addEventListener(
    "click",
    async () => {
        if (!currentUser || !isOwner) return;

        avatarList = getAvatarList();

        selectedAvatar = avatarList.find(
            avatar =>
                avatar.imageUrl === viewedProfile?.avatarUrl ||
                avatar.id === viewedProfile?.avatarId
        ) || null;

        el.avatarDialog.showModal();

        await loadAvatarLibrary();
    }
);

/* Select Avatar */

el.avatarGallery?.addEventListener("click", event => {
    const button = event.target.closest("[data-avatar-id]");

    if (!button) return;

    selectedAvatar = avatarList.find(
        avatar => avatar.id === button.dataset.avatarId
    );

    renderAvatarGallery();
});

/* Save Avatar */

$("#confirmAvatarButton")?.addEventListener(
    "click",
    async () => {
        if (!currentUser || !isOwner) return;

        if (!selectedAvatar) {
            showMessage(
                el.avatarMessage,
                "Please select an avatar.",
                true
            );
            return;
        }

        const confirmButton = $("#confirmAvatarButton");

        try {
            confirmButton.disabled = true;
            confirmButton.textContent = "Saving...";

            await updateDoc(
                doc(db, "userProfiles", currentUser.uid),
                {
                    avatarId: selectedAvatar.id,
                    avatarUrl: selectedAvatar.imageUrl,
                    updatedAt: serverTimestamp()
                }
            );

            viewedProfile = {
                ...viewedProfile,
                avatarId: selectedAvatar.id,
                avatarUrl: selectedAvatar.imageUrl
            };

            renderAvatar(el.avatar, viewedProfile);
            renderAvatar(el.avatarPreview, viewedProfile);

            el.avatarDialog.close();

            showMessage(
                el.editMessage,
                "Avatar updated successfully."
            );

            showMessage(
                el.profileMessage,
                "Profile avatar updated."
            );

        } catch (error) {
            console.error("Avatar save error:", error);

            showMessage(
                el.avatarMessage,
                "Could not save avatar. Check Firestore Rules.",
                true
            );

        } finally {
            confirmButton.disabled = false;
            confirmButton.textContent = "Use Selected Avatar";
        }
    }
);

/* ==============================================
   SEARCH ACCOUNT ID
============================================== */

async function findByAccountId(value) {
    const id = accountIdFormat(value);

    if (!/^ZNIO-\d{6}$/.test(id)) {
        throw new Error(
            "Enter a valid Account ID, e.g. ZNIO-482731"
        );
    }

    const snap = await getDoc(
        doc(db, "accountIds", id)
    );

    if (!snap.exists()) return null;

    return getProfile(snap.data().uid);
}

/* ==============================================
   FOLLOW SYSTEM
============================================== */

async function createNotification(recipientId, data) {
    if (
        !recipientId ||
        recipientId === currentUser?.uid
    ) {
        return;
    }

    const actorProfile = await getProfile(currentUser.uid);

    await addDoc(
        collection(db, "notifications"),
        {
            recipientId,
            actorId: currentUser.uid,
            actorName: displayName(actorProfile || {}),
            ...data,
            read: false,
            createdAt: serverTimestamp()
        }
    );
}

async function toggleFollow(targetUid) {
    if (
        !currentUser ||
        targetUid === currentUser.uid
    ) {
        return;
    }

    const ownRef = doc(
        db,
        "userProfiles",
        currentUser.uid
    );

    const wasFollowing =
        followingIds.includes(targetUid);

    if (wasFollowing) {
        await updateDoc(ownRef, {
            following: arrayRemove(targetUid)
        });

        followingIds = followingIds.filter(
            id => id !== targetUid
        );

    } else {
        await updateDoc(ownRef, {
            following: arrayUnion(targetUid)
        });

        followingIds = [
            ...new Set([
                ...followingIds,
                targetUid
            ])
        ];

        await createNotification(targetUid, {
            type: "follow",
            text: `${displayName(await getProfile(currentUser.uid) || {})} started following you.`
        });
    }

    updateFollowButton();

    await refreshViewedCounts(viewedUid);

    return !wasFollowing;
}

el.publicFollow?.addEventListener("click", async () => {
    if (!viewedUid) return;

    try {
        el.publicFollow.disabled = true;

        await toggleFollow(viewedUid);

    } catch (error) {
        console.error(error);

        alert(
            "Could not update Follow. Check Firestore Rules."
        );

    } finally {
        el.publicFollow.disabled = false;
    }
});

async function refreshViewedCounts(uid) {
    if (!uid) return;

    try {
        const profile = await getProfile(uid);

        if (!profile || viewedUid !== uid) return;

        const followers = await getDocs(
            query(
                collection(db, "userProfiles"),
                where("following", "array-contains", uid)
            )
        );

        if (viewedUid !== uid) return;

        el.followers.textContent = followers.size;

        el.following.textContent =
            (profile.following || []).length;

    } catch (error) {
        console.error("Follow counts:", error);
    }
}

/* ==============================================
   FOLLOWERS / FOLLOWING
============================================== */

async function renderPeopleRow(profile) {
    const avatar = profile.avatarUrl
        ? `
            <img src="${escapeHTML(profile.avatarUrl)}"
                 alt=""
                 loading="lazy">
          `
        : escapeHTML(
            displayName(profile).charAt(0).toUpperCase()
        );

    return `
        <article class="follow-person-row">

            <div class="mini-avatar">
                ${avatar}
            </div>

            <div class="follow-person-info">
                <strong>
                    ${escapeHTML(displayName(profile))}
                </strong>

                <p class="muted">
                    ${escapeHTML(profile.accountId || "")}
                </p>
            </div>

            <button class="text-button"
                    type="button"
                    data-view-person="${escapeHTML(profile.uid)}">
                View
            </button>

        </article>
    `;
}

async function openPeople() {
    if (!currentUser || !isOwner) return;
    if (!el.peopleSection) return;

    const version = ++peopleLoadVersion;

    if (el.profileContent) {
        el.profileContent.hidden = true;
    }

    el.peopleSection.hidden = false;

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });

    el.followersList.innerHTML =
        '<p class="muted">Loading...</p>';

    el.followingList.innerHTML =
        '<p class="muted">Loading...</p>';

    try {
        const [followersSnap, followingProfiles] =
            await Promise.all([

                getDocs(
                    query(
                        collection(db, "userProfiles"),
                        where(
                            "following",
                            "array-contains",
                            currentUser.uid
                        )
                    )
                ),

                Promise.all(
                    followingIds.map(getProfile)
                )
            ]);

        if (version !== peopleLoadVersion) return;

        const followers = followersSnap.docs.map(d => ({
            uid: d.id,
            ...d.data()
        }));

        const validFollowing =
            followingProfiles.filter(Boolean);

        if (el.peopleFollowersCount) {
            el.peopleFollowersCount.textContent =
                followers.length;
        }

        if (el.peopleFollowingCount) {
            el.peopleFollowingCount.textContent =
                validFollowing.length;
        }

        el.followersList.innerHTML = followers.length
            ? (
                await Promise.all(
                    followers.map(renderPeopleRow)
                )
            ).join("")
            : '<p class="muted">No followers yet.</p>';

        el.followingList.innerHTML = validFollowing.length
            ? (
                await Promise.all(
                    validFollowing.map(renderPeopleRow)
                )
            ).join("")
            : '<p class="muted">Not following anyone yet.</p>';

    } catch (error) {
        console.error("Connections:", error);

        if (version !== peopleLoadVersion) return;

        el.followersList.textContent =
            "Unable to load followers.";

        el.followingList.textContent =
            "Unable to load following.";
    }
}

function closePeople() {
    peopleLoadVersion++;

    if (el.peopleSection) {
        el.peopleSection.hidden = true;
    }

    if (el.profileContent) {
        el.profileContent.hidden = false;
    }

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}

$("#showFollowers")?.addEventListener(
    "click",
    openPeople
);

$("#showFollowing")?.addEventListener(
    "click",
    openPeople
);

$("#closePeople")?.addEventListener(
    "click",
    closePeople
);

/* View Public Profile */

document.addEventListener("click", event => {
    const button = event.target.closest(
        "[data-view-person]"
    );

    if (!button) return;

    const uid = button.dataset.viewPerson;

    if (!uid) return;

    location.href =
        `profile.html?user=${encodeURIComponent(uid)}`;
});

/* ==============================================
   COLLECTIONS
============================================== */

async function loadCollections(uid) {
    const snap = await getDocs(
        collection(
            db,
            "userProfiles",
            uid,
            "collections"
        )
    );

    if (viewedUid !== uid) return;

    collectionsList = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
    }));

    renderCollections();
}

function renderCollections() {
    if (!el.collectionPreview || !el.collectionList) {
        return;
    }

    const previewItems =
        collectionsList.slice(0, 3);

    el.collectionPreview.innerHTML =
        previewItems.map(item => `
            <button class="collection-preview-item"
                    type="button"
                    data-collection-id="${escapeHTML(item.id)}">
                ▤ ${escapeHTML(item.name)}
            </button>
        `).join("");

    el.collectionList.innerHTML =
        collectionsList.map(item => `
            <article class="collection-card">

                <button class="collection-open"
                        type="button"
                        data-collection-id="${escapeHTML(item.id)}">

                    <span class="collection-symbol">▤</span>

                    <strong>
                        ${escapeHTML(item.name)}
                    </strong>

                    <small>Open collection</small>

                </button>

                ${isOwner ? `
                    <button class="collection-delete"
                            type="button"
                            data-delete-collection="${escapeHTML(item.id)}"
                            aria-label="Delete collection">
                        ✕
                    </button>
                ` : ""}

            </article>
        `).join("");

    el.collectionEmpty.hidden =
        collectionsList.length > 0;
}

$("#viewCollectionsButton")?.addEventListener(
    "click",
    () => {
        const opening = el.collectionList.hidden;

        el.collectionList.hidden = !opening;
        el.collectionPreview.hidden = opening;

        $("#viewCollectionsButton").textContent =
            opening ? "Hide" : "View";
    }
);

$("#createCollectionButton")?.addEventListener(
    "click",
    () => {
        if (!currentUser || !isOwner) return;

        el.collectionName.value = "";

        el.collectionDialog.showModal();
    }
);

el.collectionForm?.addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        if (!currentUser || !isOwner) return;

        const name = el.collectionName.value.trim();

        if (!name || name.length > 50) return;

        try {
            await addDoc(
                collection(
                    db,
                    "userProfiles",
                    currentUser.uid,
                    "collections"
                ),
                {
                    name,
                    ownerId: currentUser.uid,
                    createdAt: serverTimestamp()
                }
            );

            el.collectionDialog.close();

            await loadCollections(currentUser.uid);

            showMessage(
                el.profileMessage,
                "Collection created."
            );

        } catch (error) {
            console.error(error);

            showMessage(
                el.collectionMessage,
                "Could not create collection.",
                true
            );
        }
    }
);

async function openCollection(id) {
    const item = collectionsList.find(
        c => c.id === id
    );

    if (!item || !viewedUid) return;

    selectedCollectionId = id;
    currentTab = "uploaded";

    document.querySelectorAll(".notes-tab").forEach(tab => {
        tab.classList.toggle(
            "active",
            tab.dataset.tab === "uploaded"
        );
    });

    try {
        const snap = await getDocs(
            query(
                collection(db, "studyNotes"),
                where("authorId", "==", viewedUid),
                where("collectionId", "==", id)
            )
        );

        allNotes = snap.docs.map(d => ({
            id: d.id,
            ...d.data()
        }));

        el.notesHeading.textContent = item.name;

        $("#clearCollectionFilter").hidden = false;

        renderNotes();

        $(".notes-heading")?.scrollIntoView({
            behavior: "smooth"
        });

    } catch (error) {
        console.error(error);

        showMessage(
            el.notesMessage,
            "Could not load this collection.",
            true
        );
    }
}

el.collectionList?.addEventListener(
    "click",
    async event => {
        const del = event.target.closest(
            "[data-delete-collection]"
        );

        const open = event.target.closest(
            "[data-collection-id]"
        );

        if (del && isOwner && currentUser) {
            const id = del.dataset.deleteCollection;

            const item = collectionsList.find(
                c => c.id === id
            );

            if (!confirm(
                `Delete collection "${item?.name || ""}"? Notes will remain.`
            )) {
                return;
            }

            try {
                await deleteDoc(
                    doc(
                        db,
                        "userProfiles",
                        currentUser.uid,
                        "collections",
                        id
                    )
                );

                if (selectedCollectionId === id) {
                    selectedCollectionId = null;

                    await loadPublicNotes(viewedUid);
                }

                await loadCollections(currentUser.uid);

            } catch (error) {
                console.error(error);

                alert("Could not delete collection.");
            }

            return;
        }

        if (open) {
            await openCollection(
                open.dataset.collectionId
            );
        }
    }
);

el.collectionPreview?.addEventListener(
    "click",
    async event => {
        const open = event.target.closest(
            "[data-collection-id]"
        );

        if (open) {
            await openCollection(
                open.dataset.collectionId
            );
        }
    }
);

$("#clearCollectionFilter")?.addEventListener(
    "click",
    async () => {
        selectedCollectionId = null;

        $("#clearCollectionFilter").hidden = true;

        await loadPublicNotes(viewedUid);

        el.notesHeading.textContent = isOwner
            ? "My Notes"
            : `${displayName(viewedProfile)}'s Notes`;
    }
);

/* ==============================================
   SAVED NOTES
============================================== */

function savedKey() {
    return currentUser
        ? `zunioSavedNotes_${currentUser.uid}`
        : null;
}

function normalizeSavedIds(value) {
    if (!Array.isArray(value)) return [];

    return [
        ...new Set(
            value.map(v =>
                typeof v === "string"
                    ? v
                    : v?.id
            ).filter(v =>
                typeof v === "string" && v
            )
        )
    ];
}

function getSavedIds() {
    const key = savedKey();

    if (!key) return [];

    try {
        const raw = localStorage.getItem(key);

        if (raw !== null) {
            return normalizeSavedIds(
                JSON.parse(raw)
            );
        }

        const legacy = normalizeSavedIds(
            JSON.parse(
                localStorage.getItem(
                    LEGACY_SAVED_KEY
                ) || "[]"
            )
        );

        if (legacy.length) {
            localStorage.setItem(
                key,
                JSON.stringify(legacy)
            );
        }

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

    const next = exists
        ? ids.filter(item => item !== id)
        : [...ids, id];

    localStorage.setItem(
        key,
        JSON.stringify(next)
    );

    return !exists;
}

async function loadSavedNotes() {
    if (!currentUser) return;

    const uid = currentUser.uid;
    const version = ++savedLoadVersion;
    const ids = getSavedIds();

    const result = await Promise.all(
        ids.map(async id => {
            try {
                const snap = await getDoc(
                    doc(db, "studyNotes", id)
                );

                return snap.exists()
                    ? {
                        id: snap.id,
                        ...snap.data()
                    }
                    : null;

            } catch {
                return null;
            }
        })
    );

    if (
        currentUser?.uid !== uid ||
        version !== savedLoadVersion
    ) {
        return;
    }

    savedNotes = result.filter(Boolean);

    localStorage.setItem(
        `zunioSavedNotes_${uid}`,
        JSON.stringify(
            savedNotes.map(note => note.id)
        )
    );

    renderNotes();
}

/* ==============================================
   NOTES
============================================== */

function formatDate(timestamp) {
    if (!timestamp?.toDate) {
        return "Just now";
    }

    return timestamp.toDate().toLocaleDateString(
        undefined,
        {
            year: "numeric",
            month: "short",
            day: "numeric"
        }
    );
}

/* ==============================================
   NOTE CARD
   FIXED LIVE PROFILE AVATAR
============================================== */

function renderNote(note) {
    const owner =
        currentUser?.uid === note.authorId;

    // ကိုယ့် Note ဖြစ်ရင် လက်ရှိ Profile Avatar ကို အရင်သုံးမယ်
    // Note ထဲမှာ သိမ်းထားတဲ့ Avatar ကို fallback အဖြစ်ပဲ သုံးမယ်
    const avatarUrl =
        note.authorId === viewedUid
            ? (
                viewedProfile?.avatarUrl ||
                note.authorAvatarUrl ||
                note.authorAvatar ||
                note.avatarUrl ||
                ""
            )
            : (
                note.authorAvatarUrl ||
                note.authorAvatar ||
                note.avatarUrl ||
                ""
            );

    const avatar = avatarUrl
        ? `
            <img class="note-author-avatar-image"
                 src="${escapeHTML(avatarUrl)}"
                 alt="Profile Avatar">
            <span class="note-avatar-fallback" hidden>
                ${escapeHTML(
                    (note.authorName || "L")
                        .charAt(0)
                        .toUpperCase()
                )}
            </span>
          `
        : `
            <span class="note-avatar-fallback">
                ${escapeHTML(
                    (note.authorName || "L")
                        .charAt(0)
                        .toUpperCase()
                )}
            </span>
          `;

    const menu = currentUser ? `
        <div class="note-menu-wrap">

            <button class="note-menu-button"
                    type="button"
                    data-menu-toggle="${escapeHTML(note.id)}"
                    aria-label="Note options">
                ⋮
            </button>

            <div class="note-menu"
                 data-menu="${escapeHTML(note.id)}"
                 hidden>

                <button type="button"
                        data-note-action="save"
                        data-note-id="${escapeHTML(note.id)}">
                    ${isSaved(note.id)
                        ? "★ Remove Saved"
                        : "☆ Save"}
                </button>

                <button type="button"
                        data-note-action="share"
                        data-note-id="${escapeHTML(note.id)}">
                    Share
                </button>

                ${owner ? `
                    <button class="delete-action"
                            type="button"
                            data-note-action="delete"
                            data-note-id="${escapeHTML(note.id)}">
                        Delete
                    </button>
                ` : ""}

            </div>
        </div>
    ` : "";

    return `
        <article class="note-card profile-note-card">

            <div class="note-card-header profile-note-header">

                <div class="note-author">

                    <div class="mini-avatar note-author-avatar">
                        ${avatar}
                    </div>

                    <div class="note-author-info">

                        <strong>
                            ${escapeHTML(note.authorName || "Learner")}
                        </strong>

                        <small>
                            ${formatDate(note.createdAt)}
                        </small>

                    </div>

                </div>

                ${menu}

            </div>

            <h3 class="profile-note-title">
                ${escapeHTML(note.title || "Untitled note")}
            </h3>

            <div class="note-content profile-note-content">${escapeHTML(note.content || "")}</div>

            <p class="note-meta profile-note-meta">
                ${
                    note.collectionName
                        ? `▤ ${escapeHTML(note.collectionName)} · `
                        : ""
                }
                Zunio Study Note
            </p>

        </article>
    `;
}

/* ==============================================
   RENDER NOTES + AVATAR IMAGE ERROR HANDLING
============================================== */

function renderNotes() {
    if (!el.notesList) return;

    let notes = currentTab === "saved"
        ? savedNotes
        : allNotes;

    notes = [...notes].sort((a, b) =>
        (b.createdAt?.toMillis?.() || 0) -
        (a.createdAt?.toMillis?.() || 0)
    );

    el.notesList.innerHTML =
        notes.map(renderNote).join("");

    // Broken Avatar URL အတွက် fallback
    el.notesList.querySelectorAll(
        ".note-author-avatar-image"
    ).forEach(img => {
        img.onerror = () => {
            img.hidden = true;

            const fallback =
                img.parentElement.querySelector(
                    ".note-avatar-fallback"
                );

            if (fallback) {
                fallback.hidden = false;
            }
        };
    });

    el.notesEmpty.hidden = notes.length > 0;

    el.notesEmpty.textContent =
        currentTab === "saved"
            ? "You haven't saved any notes yet."
            : "No notes to show yet.";

    if (isOwner) {
        el.notesCount.textContent =
            allNotes.length;
    }
}

async function loadPublicNotes(uid) {
    if (!uid) return;

    const snap = await getDocs(
        query(
            collection(db, "studyNotes"),
            where("authorId", "==", uid)
        )
    );

    if (viewedUid !== uid) return;

    allNotes = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
    }));

    if (isOwner) {
        el.notesCount.textContent =
            allNotes.length;
    }

    renderNotes();
}

function listenToOwnNotes(user) {
    const q = query(
        collection(db, "studyNotes"),
        where("authorId", "==", user.uid)
    );

    const unsubscribe = onSnapshot(
        q,
        snap => {
            if (
                currentUser?.uid !== user.uid ||
                viewedUid !== user.uid
            ) {
                return;
            }

            allNotes = snap.docs.map(d => ({
                id: d.id,
                ...d.data()
            }));

            el.notesCount.textContent =
                allNotes.length;

            if (!selectedCollectionId) {
                renderNotes();
            }

        },
        error => {
            console.error(error);

            showMessage(
                el.notesMessage,
                "Could not load notes. Check Firestore Rules.",
                true
            );
        }
    );

    unsubscribers.push(unsubscribe);
}

/* ==============================================
   NOTE MENU ACTIONS
============================================== */

function closeAllNoteMenus(except = null) {
    el.notesList?.querySelectorAll(".note-menu").forEach(menu => {
        if (menu === except) return;

        menu.hidden = true;

        menu.closest(".note-card")
            ?.classList.remove("menu-open");
    });
}

el.notesList?.addEventListener(
    "click",
    async event => {

        const toggle = event.target.closest(
            "[data-menu-toggle]"
        );

        if (toggle) {
            const id = toggle.dataset.menuToggle;

            const target = el.notesList.querySelector(
                `[data-menu="${CSS.escape(id)}"]`
            );

            if (!target) return;

            const opening = target.hidden;

            closeAllNoteMenus(target);

            target.hidden = !opening;

            target.closest(".note-card")
                ?.classList.toggle(
                    "menu-open",
                    opening
                );

            return;
        }

        const button = event.target.closest(
            "[data-note-action]"
        );

        if (!button || !currentUser) return;

        const id = button.dataset.noteId;
        const action = button.dataset.noteAction;

        const note = [
            ...allNotes,
            ...savedNotes
        ].find(item => item.id === id);

        if (!note) return;

        closeAllNoteMenus();

        if (action === "save") {
            const saved = toggleSaved(id);

            if (currentTab === "saved") {
                await loadSavedNotes();
            } else {
                renderNotes();
            }

            showMessage(
                el.notesMessage,
                saved
                    ? "Note saved."
                    : "Removed from Saved Notes."
            );
        }

        if (action === "share") {
    const shareUrl =
        `${location.origin}/pages/profile.html?user=${encodeURIComponent(note.authorId)}`;

    const shareText =
        `${note.title || "Study Note"}\n\n` +
        `${note.content || ""}\n\n` +
        `Read on Zunio: ${shareUrl}`;

    try {
        if (navigator.share) {
            await navigator.share({
                title: note.title || "Zunio Study Note",
                text: shareText,
                url: shareUrl
            });

        } else {
            await copyTextToClipboard(shareText);

            showMessage(
                el.notesMessage,
                "Share link copied!"
            );
        }

    } catch (error) {
        if (error.name !== "AbortError") {
            console.error("Share error:", error);

            try {
                await copyTextToClipboard(shareText);

                showMessage(
                    el.notesMessage,
                    "Share link copied!"
                );

            } catch {
                showMessage(
                    el.notesMessage,
                    "Unable to share this note.",
                    true
                );
            }
        }
    }
}

        if (
            action === "delete" &&
            note.authorId === currentUser.uid
        ) {
            if (!confirm(
                "Delete this note permanently?"
            )) {
                return;
            }

            try {
                await deleteDoc(
                    doc(db, "studyNotes", id)
                );

                const key = savedKey();

                localStorage.setItem(
                    key,
                    JSON.stringify(
                        getSavedIds().filter(
                            item => item !== id
                        )
                    )
                );

                savedNotes = savedNotes.filter(
                    item => item.id !== id
                );

                allNotes = allNotes.filter(
                    item => item.id !== id
                );

                renderNotes();

                showMessage(
                    el.notesMessage,
                    "Note deleted."
                );

            } catch (error) {
                console.error(error);

                showMessage(
                    el.notesMessage,
                    "Unable to delete note.",
                    true
                );
            }
        }
    }
);

/* Close menus when clicking outside */

document.addEventListener("click", event => {
    if (event.target.closest(".note-menu-wrap")) {
        return;
    }

    closeAllNoteMenus();
});

/* ==============================================
   TABS
============================================== */

document.querySelectorAll(".notes-tab").forEach(button => {

    button.addEventListener("click", async () => {

        if (!isOwner) return;

        selectedCollectionId = null;

        $("#clearCollectionFilter").hidden = true;

        currentTab = button.dataset.tab;

        document.querySelectorAll(".notes-tab").forEach(tab => {
            tab.classList.toggle(
                "active",
                tab === button
            );
        });

        if (currentTab === "saved") {
            await loadSavedNotes();
        } else {
            await loadPublicNotes(viewedUid);
        }

        el.notesHeading.textContent =
            currentTab === "saved"
                ? "Saved Notes"
                : "My Notes";
    });
});

/* ==============================================
   COPY ACCOUNT ID - AUTO COPY
============================================== */

async function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
    }

    const textarea = document.createElement("textarea");

    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";

    document.body.appendChild(textarea);

    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    const copied = document.execCommand("copy");

    textarea.remove();

    if (!copied) {
        throw new Error("Copy failed");
    }

    return true;
}

$("#copyUserId")?.addEventListener("click", async () => {
    const id = viewedProfile?.accountId;

    if (!id) return;

    try {
        await copyTextToClipboard(id);

        showMessage(
            el.profileMessage,
            "Account ID copied!"
        );

    } catch (error) {
        console.error(error);

        showMessage(
            el.profileMessage,
            "Unable to copy Account ID.",
            true
        );
    }
});

/* ==============================================
   DIALOG CLOSE BUTTONS
============================================== */

document.querySelectorAll("[data-close]").forEach(button => {

    button.addEventListener("click", () => {

        document.getElementById(
            button.dataset.close
        )?.close();

    });
});

/* ==============================================
   AUTH
============================================== */

onAuthStateChanged(auth, async user => {

    stopListeners();

    currentUser = user;

    savedLoadVersion++;
    peopleLoadVersion++;

    allNotes = [];
    savedNotes = [];
    followingIds = [];
    collectionsList = [];
    avatarList = [];

    selectedCollectionId = null;
    currentTab = "uploaded";

    if (el.profileContent) {
        el.profileContent.hidden = false;
    }

    if (el.peopleSection) {
        el.peopleSection.hidden = true;
    }

    const params = new URLSearchParams(
        location.search
    );

    const requestedUid = params.get("user");

    if (!user) {

        if (requestedUid) {

            try {
                await loadViewedProfile(requestedUid);

            } catch (error) {
                console.error(error);

                el.name.textContent =
                    "Profile not found";

                el.accountId.textContent = "";

                el.notesList.innerHTML = "";

                el.notesEmpty.hidden = false;
            }

        } else {

            isOwner = false;

            el.name.textContent =
                "Welcome to Zunio";

            el.email.textContent = "";

            el.accountId.textContent =
                "Not logged in";

            el.studyLevel.textContent =
                "Not set";

            renderAvatar(el.avatar, {});

            el.notesList.innerHTML = "";

            el.notesEmpty.hidden = false;

            el.notesEmpty.textContent =
                "Log in to view your notes.";

            $("#collectionSection").hidden = true;

            $("#editNameButton").hidden = true;
            $("#copyUserId").hidden = true;
        }

        return;
    }

    try {

        await ensureProfile(user);

        if (currentUser?.uid !== user.uid) {
            return;
        }

        const ownProfile = await getProfile(
            user.uid
        );

        followingIds =
            ownProfile?.following || [];

        const targetUid =
            requestedUid || user.uid;

        await loadViewedProfile(targetUid);

        if (currentUser?.uid !== user.uid) {
            return;
        }

        if (targetUid === user.uid) {

            listenToOwnNotes(user);

            const profileUnsubscribe = onSnapshot(
                doc(db, "userProfiles", user.uid),

                snap => {
                    if (
                        !snap.exists() ||
                        currentUser?.uid !== user.uid
                    ) {
                        return;
                    }

                    followingIds =
                        snap.data().following || [];

                    el.following.textContent =
                        followingIds.length;

                    updateFollowButton();
                }
            );

            unsubscribers.push(
                profileUnsubscribe
            );

            const followerUnsubscribe = onSnapshot(
                query(
                    collection(db, "userProfiles"),
                    where(
                        "following",
                        "array-contains",
                        user.uid
                    )
                ),

                snap => {
                    if (
                        currentUser?.uid === user.uid
                    ) {
                        el.followers.textContent =
                            snap.size;
                    }
                }
            );

            unsubscribers.push(
                followerUnsubscribe
            );
        }

    } catch (error) {
        console.error(
            "Profile initialization:",
            error
        );

        showMessage(
            el.profileMessage,
            "Could not load profile. Check Firebase and Firestore Rules.",
            true
        );
    }
});

/* ==============================================
   LOAD VIEWED PROFILE
============================================== */

async function loadViewedProfile(uid) {

    const profile = await getProfile(uid);

    if (!profile) {
        throw new Error("PROFILE_NOT_FOUND");
    }

    renderProfile(
        profile,
        currentUser
    );

    $("#collectionSection").hidden = false;

    $("#createCollectionButton").hidden =
        !isOwner;

    $("#notesTabs").hidden =
        !isOwner;

    await Promise.all([
        loadPublicNotes(uid),
        loadCollections(uid),
        refreshViewedCounts(uid)
    ]);

    if (isOwner) {

        await loadSavedNotes();

    } else {

        currentTab = "uploaded";

        el.notesHeading.textContent =
            `${displayName(profile)}'s Notes`;

        el.notesTabs.hidden = true;
    }
}
