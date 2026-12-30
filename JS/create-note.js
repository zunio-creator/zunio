
/* ==============================================
   ZUNIO CREATE NOTE
   GitHub Folder Avatar
   Firebase + Collections
   Draft + Publish
   Live Profile Avatar
============================================== */

import { auth } from "./firebase-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";

import {
    getFirestore,
    doc,
    getDoc,
    collection,
    getDocs,
    addDoc,
    query,
    where,
    serverTimestamp,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

const db = getFirestore(auth.app);
const $ = selector => document.querySelector(selector);

const el = {
    form: $("#createNoteForm"),
    title: $("#noteTitle"),
    content: $("#noteContent"),
    category: $("#noteCategory"),
    collection: $("#noteCollection"),

    avatar: $("#authorAvatar"),
    initial: $("#authorInitial"),
    name: $("#authorName"),
    accountId: $("#authorId"),

    count: $("#characterCount"),
    draft: $("#draftButton"),
    publish: $("#publishButton"),
    message: $("#formMessage")
};

let currentUser = null;
let currentProfile = null;
let collectionsList = [];
let profileUnsubscribe = null;

const DRAFT_KEY = "zunioCreateNoteDraft";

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

function showMessage(text, error = false) {
    if (!el.message) return;

    el.message.textContent = text;
    el.message.style.color = error ? "#dc2626" : "#16a34a";
}

function displayName(profile = {}) {
    return profile.displayName ||
        profile.name ||
        profile.email?.split("@")[0] ||
        "Learner";
}

/* ==============================================
   PROFILE AVATAR
============================================== */

function getProfileAvatar(profile = {}) {
    return (
        profile.avatarUrl ||
        profile.photoURL ||
        profile.photoUrl ||
        profile.avatar ||
        ""
    );
}

function renderAuthor(profile = {}) {
    const name = displayName(profile);

    if (el.name) {
        el.name.textContent = name;
    }

    if (el.accountId) {
        el.accountId.textContent =
            `Account ID: ${profile.accountId || "Not assigned"}`;
    }

    if (el.initial) {
        el.initial.textContent = name.charAt(0).toUpperCase();
    }

    const avatarUrl = getProfileAvatar(profile);

    if (avatarUrl && el.avatar) {
        el.avatar.src = avatarUrl;
        el.avatar.hidden = false;

        if (el.initial) {
            el.initial.hidden = true;
        }

        el.avatar.onerror = () => {
            el.avatar.hidden = true;

            if (el.initial) {
                el.initial.hidden = false;
            }
        };

    } else {
        if (el.avatar) {
            el.avatar.hidden = true;
        }

        if (el.initial) {
            el.initial.hidden = false;
        }
    }
}

/* ==============================================
   PROFILE LIVE LISTENER
============================================== */

function stopProfileListener() {
    if (profileUnsubscribe) {
        profileUnsubscribe();
        profileUnsubscribe = null;
    }
}

function listenToProfile(uid) {
    stopProfileListener();

    profileUnsubscribe = onSnapshot(
        doc(db, "userProfiles", uid),

        snapshot => {
            if (
                !snapshot.exists() ||
                currentUser?.uid !== uid
            ) {
                return;
            }

            currentProfile = {
                uid,
                ...snapshot.data()
            };

            renderAuthor(currentProfile);
        },

        error => {
            console.error("Profile listener:", error);
        }
    );
}

/* ==============================================
   LOAD COLLECTIONS
============================================== */

async function loadCollections(uid) {
    try {
        const snap = await getDocs(
            collection(db, "userProfiles", uid, "collections")
        );

        if (currentUser?.uid !== uid) return;

        collectionsList = snap.docs.map(d => ({
            id: d.id,
            ...d.data()
        }));

        if (!el.collection) return;

        el.collection.innerHTML =
            '<option value="">No collection</option>' +
            collectionsList.map(item => `
                <option value="${escapeHTML(item.id)}">
                    ${escapeHTML(item.name || "Untitled Collection")}
                </option>
            `).join("");

    } catch (error) {
        console.error("Load collections:", error);
        showMessage("Could not load collections.", true);
    }
}

/* ==============================================
   CHARACTER COUNT
============================================== */

el.content?.addEventListener("input", () => {
    if (!el.count) return;

    el.count.textContent =
        `${el.content.value.length} / 20000`;
});

/* ==============================================
   SAVE DRAFT
============================================== */

function saveDraft() {
    if (!currentUser) {
        showMessage("Please log in first.", true);
        return;
    }

    const draft = {
        title: el.title.value,
        content: el.content.value,
        category: el.category.value,
        collectionId: el.collection.value,
        savedAt: Date.now()
    };

    localStorage.setItem(
        `${DRAFT_KEY}_${currentUser.uid}`,
        JSON.stringify(draft)
    );

    showMessage("Draft saved on this device.");
}

function loadDraft() {
    if (!currentUser) return;

    try {
        const raw = localStorage.getItem(
            `${DRAFT_KEY}_${currentUser.uid}`
        );

        if (!raw) return;

        const draft = JSON.parse(raw);

        el.title.value = draft.title || "";
        el.content.value = draft.content || "";
        el.category.value = draft.category || "";
        el.collection.value = draft.collectionId || "";

        if (el.count) {
            el.count.textContent =
                `${el.content.value.length} / 20000`;
        }

    } catch (error) {
        console.error("Draft loading:", error);
    }
}

el.draft?.addEventListener("click", saveDraft);

/* ==============================================
   PUBLISH NOTE
============================================== */

el.form?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !currentProfile) {
        showMessage("Please log in before publishing.", true);
        return;
    }

    const title = el.title.value.trim();
    const content = el.content.value.trim();
    const category = el.category.value;
    const collectionId = el.collection.value;

    if (!title || !content || !category) {
        showMessage("Please complete all required fields.", true);
        return;
    }

    if (title.length > 150 || content.length > 20000) {
        showMessage("Your note exceeds the allowed length.", true);
        return;
    }

    const selectedCollection = collectionsList.find(
        item => item.id === collectionId
    );

    el.publish.disabled = true;

    if (el.draft) {
        el.draft.disabled = true;
    }

    el.publish.textContent = "Publishing...";

    try {
        // Always retrieve the latest selected Profile Avatar.
        const profileSnap = await getDoc(
            doc(db, "userProfiles", currentUser.uid)
        );

        if (!profileSnap.exists()) {
            throw new Error("Profile not found.");
        }

        const latestProfile = {
            uid: currentUser.uid,
            ...profileSnap.data()
        };

        currentProfile = latestProfile;

        const authorAvatar = getProfileAvatar(latestProfile);
        const authorName = displayName(latestProfile);

        renderAuthor(latestProfile);

        await addDoc(
            collection(db, "studyNotes"),
            {
                title,
                content,
                category,

                authorId: currentUser.uid,
                authorName,

                // Compatible avatar fields
                authorAvatar,
                authorAvatarUrl: authorAvatar,
                avatarUrl: authorAvatar,

                // Community compatibility
                authorPhoto: authorAvatar,
                authorPhotoURL: authorAvatar,
                photoURL: authorAvatar,

                authorAvatarId: latestProfile.avatarId || "",
                authorEmail: currentUser.email || "",

                shared: true,

                collectionId: collectionId || "",
                collectionName: selectedCollection?.name || "",

                likedBy: [],

                createdAt: serverTimestamp()
            }
        );

        // Notify followers.
        try {
            const followerSnap = await getDocs(
                query(
                    collection(db, "userProfiles"),
                    where("following", "array-contains", currentUser.uid)
                )
            );

            await Promise.all(
                followerSnap.docs.map(item =>
                    addDoc(
                        collection(db, "notifications"),
                        {
                            recipientId: item.id,
                            actorId: currentUser.uid,
                            actorName,
                            actorPhoto: authorAvatar,

                            type: "new_note",

                            text: `${authorName} published a new note: ${title}`,

                            read: false,
                            createdAt: serverTimestamp()
                        }
                    )
                )
            );

        } catch (notificationError) {
            console.warn("Notification error:", notificationError);
        }

        localStorage.removeItem(
            `${DRAFT_KEY}_${currentUser.uid}`
        );

        el.form.reset();

        if (el.count) {
            el.count.textContent = "0 / 20000";
        }

        showMessage("Your note has been published successfully!");

    } catch (error) {
        console.error("Publish note:", error);

        showMessage(
            error.message || "Unable to publish note. Please check Firebase Rules.",
            true
        );

    } finally {
        el.publish.disabled = false;

        if (el.draft) {
            el.draft.disabled = false;
        }

        el.publish.textContent = "Publish Note";
    }
});

/* ==============================================
   AUTH STATE
============================================== */

onAuthStateChanged(auth, async user => {
    stopProfileListener();

    currentUser = user;
    currentProfile = null;
    collectionsList = [];

    if (!user) {
        if (el.name) el.name.textContent = "Not logged in";

        if (el.accountId) {
            el.accountId.textContent = "Please log in to create a note.";
        }

        if (el.avatar) el.avatar.hidden = true;
        if (el.initial) el.initial.hidden = false;

        if (el.publish) el.publish.disabled = true;
        if (el.draft) el.draft.disabled = true;

        showMessage("Please log in before creating a note.", true);
        return;
    }

    try {
        const profileSnap = await getDoc(
            doc(db, "userProfiles", user.uid)
        );

        if (!profileSnap.exists()) {
            throw new Error(
                "Profile not found. Please visit your Profile page first."
            );
        }

        if (currentUser?.uid !== user.uid) return;

        currentProfile = {
            uid: user.uid,
            ...profileSnap.data()
        };

        renderAuthor(currentProfile);

        listenToProfile(user.uid);

        await loadCollections(user.uid);

        if (currentUser?.uid !== user.uid) return;

        loadDraft();

        if (el.publish) el.publish.disabled = false;
        if (el.draft) el.draft.disabled = false;

    } catch (error) {
        console.error("Create Note initialization:", error);

        showMessage(
            error.message || "Could not load your profile.",
            true
        );
    }
});
