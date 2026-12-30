
/* =========================================
   ZUNIO COMMUNITY
   Firebase + Like + Save + Follow
   Comments + Notifications + Profile Avatar
   Account ID Search
========================================= */

import { auth } from "./firebase-config.js";

import {
    getFirestore,
    collection,
    query,
    orderBy,
    limit,
    onSnapshot,
    updateDoc,
    doc,
    getDoc,
    setDoc,
    arrayUnion,
    arrayRemove,
    addDoc,
    serverTimestamp,
    where
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";


const db = getFirestore(auth.app);


/* =========================================
   DOM ELEMENTS
========================================= */

const notesFeed = document.getElementById("notesFeed");

const searchInput = document.getElementById("searchInput");
const searchToggle = document.getElementById("searchToggle");
const communitySearch = document.getElementById("communitySearch");
const searchClear = document.getElementById("searchClear");

const feedMessage = document.getElementById("feedMessage");
const emptyState = document.getElementById("emptyState");

const headerAvatar = document.getElementById("headerAvatar");
const headerAvatarImage = document.getElementById("headerAvatarImage");
const headerAvatarFallback = document.getElementById("headerAvatarFallback");

const desktopMenuBtn = document.getElementById("desktopMenuBtn");
const desktopDropdown = document.getElementById("desktopDropdown");

const notificationBtn = document.getElementById("notificationBtn");
const notificationBadge = document.getElementById("notificationBadge");
const notificationDropdown = document.getElementById("notificationDropdown");
const notificationList = document.getElementById("notificationList");
const notificationClose = document.getElementById("notificationClose");


/* =========================================
   GLOBAL STATE
========================================= */

let allNotes = [];

let currentUser = null;

let currentDisplayName = "Zunio Learner";
let currentPhotoURL = "";

let followingIds = new Set();

let profileUnsubscribe = null;
let notesUnsubscribe = null;
let notificationUnsubscribe = null;

const openedComments = new Set();

const commentListeners = new Map();
const commentsCache = new Map();

const userProfileCache = new Map();
const userProfileRequests = new Map();

let accountSearchTimer = null;
let accountSearchVersion = 0;


/* =========================================
   SAVED NOTES
========================================= */

function getSavedKey() {
    return currentUser
        ? `zunioSavedNotes_${currentUser.uid}`
        : null;
}


function getSavedNotes() {
    const key = getSavedKey();

    if (!key) return [];

    try {
        const saved = JSON.parse(
            localStorage.getItem(key) || "[]"
        );

        if (!Array.isArray(saved)) return [];

        return saved
            .map(item =>
                typeof item === "string"
                    ? item
                    : item?.id
            )
            .filter(id =>
                typeof id === "string" && id.length > 0
            );

    } catch (error) {
        console.error("Saved notes error:", error);
        return [];
    }
}


function saveSavedNotes(ids) {
    const key = getSavedKey();

    if (!key) return;

    localStorage.setItem(
        key,
        JSON.stringify([...new Set(ids)])
    );
}


function isSaved(noteId) {
    return getSavedNotes().includes(noteId);
}


/* =========================================
   HELPERS
========================================= */

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}


function safeURL(value = "") {
    const raw = String(value).trim();

    if (!raw) return "";

    try {
        const parsed = new URL(raw, window.location.href);

        if (
            parsed.protocol === "https:" ||
            parsed.protocol === "http:"
        ) {
            return escapeHTML(parsed.href);
        }

    } catch (error) {
        console.error("Invalid image URL:", raw);
    }

    return "";
}


function getInitial(name = "") {
    const cleanName = String(name).trim();

    return cleanName
        ? cleanName.charAt(0).toUpperCase()
        : "Z";
}


function formatDate(timestamp) {
    if (!timestamp?.toDate) return "Recently";

    return timestamp.toDate().toLocaleDateString(
        undefined,
        {
            year: "numeric",
            month: "short",
            day: "numeric"
        }
    );
}


function formatCommentDate(timestamp) {
    if (!timestamp?.toDate) return "Just now";

    return timestamp.toDate().toLocaleString(
        undefined,
        {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        }
    );
}


function formatNotificationDate(timestamp) {
    if (!timestamp?.toDate) return "Just now";

    const date = timestamp.toDate();
    const now = new Date();

    const difference = Math.floor(
        (now - date) / 1000
    );

    if (difference < 60) return "Just now";

    if (difference < 3600) {
        return `${Math.floor(difference / 60)}m ago`;
    }

    if (difference < 86400) {
        return `${Math.floor(difference / 3600)}h ago`;
    }

    if (difference < 604800) {
        return `${Math.floor(difference / 86400)}d ago`;
    }

    return date.toLocaleDateString(
        undefined,
        {
            month: "short",
            day: "numeric"
        }
    );
}


/* =========================================
   PROFILE AVATAR HELPER
========================================= */

function getProfilePhoto(profile = {}) {
    return (
        profile.avatarUrl ||
        profile.avatarURL ||
        profile.photoURL ||
        profile.photoUrl ||
        profile.profileImage ||
        ""
    );
}


function getProfileName(profile = {}) {
    return (
        profile.displayName ||
        profile.name ||
        profile.email?.split("@")[0] ||
        "Zunio Learner"
    );
}


/* =========================================
   USER PROFILE CACHE
========================================= */

async function getUserProfile(uid) {
    if (!uid) return null;

    if (userProfileCache.has(uid)) {
        return userProfileCache.get(uid);
    }

    if (userProfileRequests.has(uid)) {
        return userProfileRequests.get(uid);
    }

    const request = getDoc(
        doc(db, "userProfiles", uid)
    )
    .then(snapshot => {

        if (!snapshot.exists()) return null;

        const profile = {
            uid: snapshot.id,
            ...snapshot.data()
        };

        userProfileCache.set(uid, profile);

        return profile;
    })
    .catch(error => {

        console.error(
            "User profile loading error:",
            error
        );

        return null;
    })
    .finally(() => {
        userProfileRequests.delete(uid);
    });

    userProfileRequests.set(uid, request);

    return request;
}


async function preloadUserProfiles(ids = []) {
    const uniqueIds = [
        ...new Set(
            ids.filter(id =>
                typeof id === "string" && id.length > 0
            )
        )
    ];

    await Promise.all(
        uniqueIds.map(getUserProfile)
    );
}


/* =========================================
   HEADER PROFILE AVATAR
========================================= */

function updateHeaderAvatar() {
    if (!headerAvatar) return;

    if (headerAvatarImage) {
        headerAvatarImage.onerror = null;
    }

    headerAvatar.title = currentUser
        ? currentDisplayName
        : "My Profile";

    const photoURL = safeURL(currentPhotoURL);

    if (photoURL && headerAvatarImage) {

        headerAvatarImage.src = photoURL;
        headerAvatarImage.hidden = false;

        if (headerAvatarFallback) {
            headerAvatarFallback.hidden = true;
        }

        headerAvatarImage.onerror = () => {

            headerAvatarImage.hidden = true;

            if (headerAvatarFallback) {
                headerAvatarFallback.hidden = false;

                headerAvatarFallback.textContent =
                    getInitial(currentDisplayName);
            }
        };

    } else {

        if (headerAvatarImage) {
            headerAvatarImage.removeAttribute("src");
            headerAvatarImage.hidden = true;
        }

        if (headerAvatarFallback) {
            headerAvatarFallback.hidden = false;

            headerAvatarFallback.textContent =
                currentUser
                    ? getInitial(currentDisplayName)
                    : "?";
        }
    }
}


/* =========================================
   ICONS
========================================= */

const icons = {

    bookmark: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1Z"/>
        </svg>
    `,

    like: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20.4 8.8c0 5-8.4 10.7-8.4 10.7S3.6 13.8 3.6 8.8a4.5 4.5 0 0 1 8.4-2.2 4.5 4.5 0 0 1 8.4 2.2Z"/>
        </svg>
    `,

    advise: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 3 10.5 13.5"/>
            <path d="m21 3-6.7 18-3.8-7.5L3 9.7 21 3Z"/>
        </svg>
    `,

    send: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m22 2-7 20-4-9-9-4Z"/>
            <path d="M22 2 11 13"/>
        </svg>
    `
};


/* =========================================
   NOTIFICATION SYSTEM
   Reads recipient Settings from Firestore
========================================= */

async function createNotification({
    recipientId,
    type,
    message,
    noteId = ""
}) {

    if (!currentUser || !recipientId) return;

    if (recipientId === currentUser.uid) return;

    try {

        // Read recipient profile
        const recipientSnapshot = await getDoc(
            doc(db, "userProfiles", recipientId)
        );

        const preferences = recipientSnapshot.exists()
            ? recipientSnapshot.data().notificationSettings || {}
            : {};

        // Match notification type with Settings HTML
        const preferenceKey = {
            like: "likeNotifications",
            comment: "commentNotifications",
            follow: "followNotifications"
        }[type];

        // Do not create notification when disabled
        if (
            preferenceKey &&
            preferences[preferenceKey] === false
        ) {
            return;
        }

        // Create notification with existing data structure
        await addDoc(
            collection(db, "notifications"),
            {
                recipientId,

                actorId: currentUser.uid,
                actorName: currentDisplayName,
                actorPhoto: currentPhotoURL || "",

                type,

                text: message,
                message: message,

                noteId,

                read: false,
                createdAt: serverTimestamp()
            }
        );

    } catch (error) {

        console.error(
            "Notification creation error:",
            error
        );
    }
}


/* =========================================
   RENDER NOTIFICATIONS
========================================= */

function renderNotifications(snapshot) {
    if (!notificationList) return;

    const notifications = snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
    }));

    const unreadCount = notifications.filter(
        item => item.read !== true
    ).length;

    if (notificationBadge) {

        notificationBadge.hidden = unreadCount === 0;

        notificationBadge.textContent =
            unreadCount > 99
                ? "99+"
                : String(unreadCount);
    }

    if (!notifications.length) {

        notificationList.innerHTML = `
            <div class="notification-empty">
                No notifications yet.
            </div>
        `;

        return;
    }

    notificationList.innerHTML = notifications.map(item => {

        const actorProfile =
            userProfileCache.get(item.actorId) || {};

        const actorName = escapeHTML(
            item.actorName ||
            getProfileName(actorProfile)
        );

        const message = escapeHTML(
            item.text ||
            item.message ||
            "interacted with you."
        );

        const photoURL = safeURL(
            getProfilePhoto(actorProfile) ||
            item.actorPhoto ||
            ""
        );

        const avatar = photoURL
            ? `
                <img
                    src="${photoURL}"
                    alt=""
                    loading="lazy"
                >
            `
            : escapeHTML(
                getInitial(
                    item.actorName ||
                    getProfileName(actorProfile)
                )
            );

        const unreadClass =
            item.read === true ? "" : "unread";

        return `
            <div
                class="notification-item ${unreadClass}"
                data-notification-id="${escapeHTML(item.id)}"
                data-note-id="${escapeHTML(item.noteId || "")}"
                data-actor-id="${escapeHTML(item.actorId || "")}"
            >

                <div class="notification-avatar">
                    ${avatar}
                </div>

                <div class="notification-content">

                    <p>
                        <strong>${actorName}</strong>
                        ${message}
                    </p>

                    <small>
                        ${escapeHTML(
                            formatNotificationDate(item.createdAt)
                        )}
                    </small>

                </div>

            </div>
        `;

    }).join("");
}


/* =========================================
   LOAD NOTIFICATIONS
========================================= */

function loadNotifications() {
    if (!currentUser || !notificationList) return;

    if (notificationUnsubscribe) {
        notificationUnsubscribe();
        notificationUnsubscribe = null;
    }

    const notificationsQuery = query(
        collection(db, "notifications"),

        where(
            "recipientId",
            "==",
            currentUser.uid
        ),

        orderBy("createdAt", "desc"),

        limit(40)
    );

    notificationUnsubscribe = onSnapshot(
        notificationsQuery,

        snapshot => {

            renderNotifications(snapshot);

            const actorIds = snapshot.docs.map(
                item => item.data().actorId
            );

            preloadUserProfiles(actorIds).then(() => {

                // Recheck user before rendering
                if (!currentUser) return;

                renderNotifications(snapshot);
            });
        },

        error => {

            console.error(
                "Notification loading error:",
                error
            );

            notificationList.innerHTML = `
                <div class="notification-empty">
                    Could not load notifications.
                </div>
            `;
        }
    );
}


/* =========================================
   MARK NOTIFICATION AS READ
========================================= */

async function markNotificationAsRead(notificationId) {
    if (!currentUser || !notificationId) return;

    try {

        await updateDoc(
            doc(
                db,
                "notifications",
                notificationId
            ),
            {
                read: true
            }
        );

    } catch (error) {

        console.error(
            "Mark notification read error:",
            error
        );
    }
}


/* =========================================
   NOTIFICATION DROPDOWN
========================================= */

function closeNotifications() {
    if (!notificationDropdown || !notificationBtn) return;

    notificationDropdown.hidden = true;

    notificationBtn.classList.remove("active");

    notificationBtn.setAttribute(
        "aria-expanded",
        "false"
    );
}


function toggleNotifications() {
    if (!notificationDropdown || !notificationBtn) return;

    const opening = notificationDropdown.hidden;

    notificationDropdown.hidden = !opening;

    notificationBtn.classList.toggle(
        "active",
        opening
    );

    notificationBtn.setAttribute(
        "aria-expanded",
        String(opening)
    );

    if (opening) {
        closeDesktopMenu();
    }
}


notificationBtn?.addEventListener(
    "click",
    event => {
        event.stopPropagation();
        toggleNotifications();
    }
);


notificationClose?.addEventListener(
    "click",
    closeNotifications
);


notificationDropdown?.addEventListener(
    "click",
    async event => {

        const item = event.target.closest(
            ".notification-item"
        );

        if (!item) return;

        const notificationId =
            item.dataset.notificationId;

        const noteId =
            item.dataset.noteId;

        const actorId =
            item.dataset.actorId;

        await markNotificationAsRead(notificationId);

        closeNotifications();

        if (noteId) {

            const target = document.getElementById(
                `note-${CSS.escape(noteId)}`
            );

            target?.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });

        } else if (actorId) {

            window.location.href =
                `profile.html?user=${encodeURIComponent(actorId)}`;
        }
    }
);


/* =========================================
   DESKTOP MENU
========================================= */

function closeDesktopMenu() {
    if (!desktopDropdown || !desktopMenuBtn) return;

    desktopDropdown.hidden = true;

    desktopMenuBtn.classList.remove("active");

    desktopMenuBtn.setAttribute(
        "aria-expanded",
        "false"
    );
}


desktopMenuBtn?.addEventListener("click", event => {

    event.stopPropagation();

    const opening = desktopDropdown.hidden;

    desktopDropdown.hidden = !opening;

    desktopMenuBtn.classList.toggle(
        "active",
        opening
    );

    desktopMenuBtn.setAttribute(
        "aria-expanded",
        String(opening)
    );

    if (opening) {
        closeNotifications();
    }
});


document.addEventListener("click", event => {

    if (
        desktopDropdown &&
        !desktopDropdown.hidden &&
        !event.target.closest(".desktop-menu-wrap")
    ) {
        closeDesktopMenu();
    }

    if (
        notificationDropdown &&
        !notificationDropdown.hidden &&
        !event.target.closest(".notification-wrap")
    ) {
        closeNotifications();
    }
});


document.addEventListener("keydown", event => {

    if (event.key === "Escape") {

        closeDesktopMenu();
        closeNotifications();

        if (communitySearch && !communitySearch.hidden) {
            closeSearch();
        }
    }
});


/* =========================================
   FOLLOW STATUS
========================================= */

function isFollowing(authorId) {
    return Boolean(
        authorId &&
        followingIds.has(authorId)
    );
}


async function followUser(authorId, button) {

    if (!currentUser) {
        alert("Please log in to follow this user.");
        return;
    }

    if (!authorId || authorId === currentUser.uid) return;

    if (isFollowing(authorId)) return;

    button.disabled = true;

    try {

        const profileRef = doc(
            db,
            "userProfiles",
            currentUser.uid
        );

        await setDoc(
            profileRef,
            {
                uid: currentUser.uid,
                following: arrayUnion(authorId)
            },
            { merge: true }
        );

        followingIds.add(authorId);

        await createNotification({
            recipientId: authorId,
            type: "follow",
            message: "started following you."
        });

        renderNotes();

    } catch (error) {

        console.error("Follow error:", error);

        alert(
            "Could not follow this user. Please try again."
        );

    } finally {

        button.disabled = false;
    }
}


/* =========================================
   COMMENTS RENDER
========================================= */

function renderComments(noteId) {

    const panel = notesFeed?.querySelector(
        `.comments-panel[data-comments-id="${CSS.escape(noteId)}"]`
    );

    if (!panel) return;

    const list = panel.querySelector(".comments-list");

    if (!list) return;

    const comments = commentsCache.get(noteId) || [];

    if (!comments.length) {

        list.innerHTML = `
            <p class="no-comments">
                No comments yet. Be the first to comment.
            </p>
        `;

        return;
    }

    list.innerHTML = comments.map(comment => {

        const authorProfile =
            userProfileCache.get(comment.authorId) || {};

        const authorName =
            comment.authorName ||
            getProfileName(authorProfile);

        const photoURL = safeURL(
            getProfilePhoto(authorProfile) ||
            comment.authorPhoto ||
            comment.authorAvatar ||
            ""
        );

        const avatar = photoURL
            ? `
                <img
                    src="${photoURL}"
                    alt=""
                    loading="lazy"
                >
            `
            : escapeHTML(getInitial(authorName));

        return `
            <div class="comment-item">

                <div class="comment-avatar">
                    ${avatar}
                </div>

                <div class="comment-body">

                    <strong class="comment-author">
                        ${escapeHTML(authorName)}
                    </strong>

                    <p class="comment-text">
                        ${escapeHTML(comment.text || "")}
                    </p>

                    <small class="comment-date">
                        ${escapeHTML(
                            formatCommentDate(comment.createdAt)
                        )}
                    </small>

                </div>

            </div>
        `;

    }).join("");
}


/* =========================================
   COMMENT LISTENERS
========================================= */

function stopCommentListener(noteId) {

    const unsubscribe = commentListeners.get(noteId);

    if (unsubscribe) {

        unsubscribe();

        commentListeners.delete(noteId);
    }
}


function startCommentListener(noteId) {

    if (commentListeners.has(noteId)) return;

    const commentsQuery = query(
        collection(db, "studyNotes", noteId, "comments"),
        orderBy("createdAt", "asc")
    );

    const unsubscribe = onSnapshot(
        commentsQuery,

        snapshot => {

            const comments = snapshot.docs.map(item => ({
                id: item.id,
                ...item.data()
            }));

            commentsCache.set(noteId, comments);

            renderComments(noteId);

            preloadUserProfiles(
                comments.map(comment => comment.authorId)
            ).then(() => {
                renderComments(noteId);
            });
        },

        error => {

            console.error(
                "Comment loading error:",
                error
            );

            const panel = notesFeed?.querySelector(
                `.comments-panel[data-comments-id="${CSS.escape(noteId)}"]`
            );

            const list = panel?.querySelector(".comments-list");

            if (list) {

                list.innerHTML = `
                    <p class="no-comments">
                        Could not load comments.
                    </p>
                `;
            }
        }
    );

    commentListeners.set(noteId, unsubscribe);
}


function syncCommentListeners() {

    for (const noteId of commentListeners.keys()) {

        if (!openedComments.has(noteId)) {
            stopCommentListener(noteId);
        }
    }

    openedComments.forEach(noteId => {
        startCommentListener(noteId);
    });
}


/* =========================================
   COMMENT PANEL
========================================= */

function renderCommentPanel(note) {

    if (!openedComments.has(note.id)) return "";

    return `
        <div
            class="comments-panel"
            data-comments-id="${escapeHTML(note.id)}"
        >

            <h4 class="comments-heading">
                Comments
            </h4>

            <div class="comments-list">

                <p class="no-comments">
                    Loading comments...
                </p>

            </div>

            ${
                currentUser
                    ? `
                        <form
                            class="comment-form"
                            data-comment-form="${escapeHTML(note.id)}"
                        >

                            <input
                                type="text"
                                class="comment-input"
                                name="comment"
                                maxlength="2000"
                                placeholder="Write a comment..."
                                autocomplete="off"
                                required
                            >

                            <button
                                type="submit"
                                class="comment-submit"
                                aria-label="Send comment"
                            >
                                ${icons.send}
                            </button>

                        </form>
                    `
                    : `
                        <p class="comment-login-message">
                            Please log in to write a comment.
                        </p>
                    `
            }

        </div>
    `;
}


/* =========================================
   RENDER POST
========================================= */

function renderNote(note) {

    const likedBy = Array.isArray(note.likedBy)
        ? note.likedBy
        : [];

    const isLiked = currentUser
        ? likedBy.includes(currentUser.uid)
        : false;

    const saved = isSaved(note.id);

    const authorProfile =
        userProfileCache.get(note.authorId) || {};

    const authorName =
        note.authorName ||
        getProfileName(authorProfile);

    const author = escapeHTML(authorName);

    const title = escapeHTML(note.title || "");
    const content = escapeHTML(note.content || "");

    const date = formatDate(note.createdAt);

    const isOwnPost = Boolean(
        currentUser &&
        note.authorId === currentUser.uid
    );

    const alreadyFollowing = isFollowing(note.authorId);

    const authorPhoto = safeURL(
        getProfilePhoto(authorProfile) ||
        note.authorAvatar ||
        note.authorAvatarUrl ||
        note.authorPhoto ||
        note.authorPhotoURL ||
        note.photoURL ||
        ""
    );

    const avatar = authorPhoto
        ? `
            <img
                src="${authorPhoto}"
                alt="${author}"
                loading="lazy"
            >
        `
        : escapeHTML(getInitial(authorName));


    /* FOLLOW BUTTON */

    let followButton = "";

    if (!isOwnPost && note.authorId) {

        if (alreadyFollowing) {

            followButton = `
                <span class="following-label">
                    Following
                </span>
            `;

        } else {

            followButton = `
                <button
                    type="button"
                    class="follow-pill"
                    data-action="follow"
                    data-author-id="${escapeHTML(note.authorId)}"
                >
                    Follow
                </button>
            `;
        }
    }


    /* ATTACHMENT */

    let attachment = "";

    const fileURL = safeURL(note.fileUrl || "");

    if (
        fileURL &&
        (
            note.fileType === "image" ||
            String(note.fileType || "").startsWith("image/")
        )
    ) {

        attachment = `
            <img
                class="post-image"
                src="${fileURL}"
                alt="Study attachment"
                loading="lazy"
            >
        `;

    } else if (
        fileURL &&
        (
            note.fileType === "pdf" ||
            String(note.fileType || "").includes("pdf")
        )
    ) {

        attachment = `
            <div class="pdf-card">

                <div class="pdf-icon">
                    PDF
                </div>

                <div class="pdf-info">

                    <strong>
                        ${escapeHTML(
                            note.fileName || "Study document"
                        )}
                    </strong>

                    <a
                        href="${fileURL}"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Open PDF ↗
                    </a>

                </div>

            </div>
        `;
    }


    const comments = commentsCache.get(note.id) || [];

    const commentCount = comments.length;


    return `
        <article
            class="note-card"
            id="note-${escapeHTML(note.id)}"
            data-note-id="${escapeHTML(note.id)}"
        >

            <div class="post-header">

                <div
                    class="post-creator-link"
                    data-profile-id="${escapeHTML(note.authorId || "")}"
                    style="cursor:pointer;"
                >
                    <div class="post-avatar">
                        ${avatar}
                    </div>

                    <div class="post-author">
                        <strong>${author}</strong>
                        <small>${escapeHTML(date)}</small>
                    </div>
                </div>

                ${followButton}

                <button
                    type="button"
                    class="bookmark-btn ${saved ? "active" : ""}"
                    data-action="save"
                    data-id="${escapeHTML(note.id)}"
                    aria-label="${saved ? "Unsave post" : "Save post"}"
                    aria-pressed="${saved}"
                >
                    ${icons.bookmark}
                </button>

            </div>


            <div class="post-content">

                ${
                    title
                        ? `<h3 class="post-title">${title}</h3>`
                        : ""
                }

                ${
                    content
                        ? `<p class="post-text">${content}</p>`
                        : ""
                }

                ${attachment}

            </div>


            <div class="note-actions">

                <button
                    type="button"
                    data-action="like"
                    data-id="${escapeHTML(note.id)}"
                    class="${isLiked ? "active" : ""}"
                    aria-pressed="${isLiked}"
                >

                    ${icons.like}

                    <span>
                        Like${likedBy.length ? ` (${likedBy.length})` : ""}
                    </span>

                </button>


                <button
                    type="button"
                    data-action="advise"
                    data-id="${escapeHTML(note.id)}"
                    class="${openedComments.has(note.id) ? "active" : ""}"
                    aria-expanded="${openedComments.has(note.id)}"
                >

                    ${icons.advise}

                    <span>
                        Advise${commentCount ? ` (${commentCount})` : ""}
                    </span>

                </button>

            </div>


            ${renderCommentPanel(note)}

        </article>
    `;
}


/* =========================================
   ACCOUNT ID SEARCH
   ZNIO-000000
========================================= */

let accountResults = document.getElementById(
    "communityAccountResults"
);


if (!accountResults && communitySearch) {

    accountResults = document.createElement("div");

    accountResults.id = "communityAccountResults";

    accountResults.className = "community-account-results";

    accountResults.hidden = true;

    communitySearch.insertAdjacentElement(
        "afterend",
        accountResults
    );
}


async function searchAccountId(value) {

    const id = String(value || "")
        .toUpperCase()
        .replace(/\s/g, "");

    const requestVersion = ++accountSearchVersion;

    if (!/^ZNIO-\d{6}$/.test(id)) {

        if (accountResults) {
            accountResults.hidden = true;
            accountResults.innerHTML = "";
        }

        return;
    }

    if (!accountResults) return;

    accountResults.hidden = false;

    accountResults.innerHTML = `
        <div class="account-search-message">
            Searching account...
        </div>
    `;

    try {

        const accountSnapshot = await getDoc(
            doc(db, "accountIds", id)
        );

        if (requestVersion !== accountSearchVersion) return;

        if (!accountSnapshot.exists()) {

            accountResults.innerHTML = `
                <div class="account-search-message">
                    Account not found.
                </div>
            `;

            return;
        }

        const uid = accountSnapshot.data().uid;

        if (!uid) {

            accountResults.innerHTML = `
                <div class="account-search-message">
                    Account not found.
                </div>
            `;

            return;
        }

        const profile = await getUserProfile(uid);

        if (requestVersion !== accountSearchVersion) return;

        if (!profile) {

            accountResults.innerHTML = `
                <div class="account-search-message">
                    Profile not found.
                </div>
            `;

            return;
        }

        const name = escapeHTML(
            getProfileName(profile)
        );

        const avatarURL = safeURL(
            getProfilePhoto(profile)
        );

        const avatar = avatarURL
            ? `
                <img
                    src="${avatarURL}"
                    alt=""
                >
            `
            : escapeHTML(getInitial(name));

        accountResults.innerHTML = `
            <a
                class="account-search-result"
                href="profile.html?user=${encodeURIComponent(uid)}"
            >

                <div class="account-search-avatar">
                    ${avatar}
                </div>

                <div class="account-search-info">

                    <strong>${name}</strong>

                    <small>
                        ${escapeHTML(profile.accountId || id)}
                    </small>

                </div>

                <span class="account-search-view">
                    View
                </span>

            </a>
        `;

    } catch (error) {

        console.error(
            "Account search error:",
            error
        );

        if (requestVersion !== accountSearchVersion) return;

        accountResults.innerHTML = `
            <div class="account-search-message">
                Could not search account.
            </div>
        `;
    }
}


/* =========================================
   SEARCH + RENDER FEED
========================================= */

function renderNotes() {

    if (!notesFeed) return;

    const searchTerm = (
        searchInput?.value || ""
    ).trim().toLowerCase();


    const filtered = allNotes.filter(note => {

        const authorProfile =
            userProfileCache.get(note.authorId) || {};

        const searchableText = [
            note.authorId,
            note.title,
            note.content,
            note.authorName,
            authorProfile.displayName,
            authorProfile.accountId,
            note.fileName
        ]
        .join(" ")
        .toLowerCase();

        return searchableText.includes(searchTerm);
    });


    notesFeed.innerHTML = filtered
        .map(renderNote)
        .join("");


    if (emptyState) {
        emptyState.hidden = filtered.length !== 0;
    }

    syncCommentListeners();
}


/* =========================================
   SEARCH INPUT
========================================= */

searchInput?.addEventListener("input", () => {

    renderNotes();

    if (searchClear) {
        searchClear.hidden = !searchInput.value;
    }

    clearTimeout(accountSearchTimer);

    accountSearchTimer = setTimeout(() => {

        searchAccountId(searchInput.value);

    }, 300);
});


/* =========================================
   SEARCH CLEAR
========================================= */

searchClear?.addEventListener("click", () => {

    if (!searchInput) return;

    searchInput.value = "";

    searchClear.hidden = true;

    clearTimeout(accountSearchTimer);

    accountSearchVersion++;

    if (accountResults) {
        accountResults.hidden = true;
        accountResults.innerHTML = "";
    }

    renderNotes();

    searchInput.focus();
});


/* =========================================
   SEARCH TOGGLE
========================================= */

function closeSearch() {

    if (!communitySearch || !searchToggle) return;

    communitySearch.hidden = true;

    searchToggle.classList.remove("active");

    searchToggle.setAttribute(
        "aria-expanded",
        "false"
    );

    clearTimeout(accountSearchTimer);

    accountSearchVersion++;

    if (accountResults) {
        accountResults.hidden = true;
        accountResults.innerHTML = "";
    }

    if (searchInput) {
        searchInput.blur();
    }
}


searchToggle?.addEventListener("click", () => {

    if (!communitySearch) return;

    const opening = communitySearch.hidden;

    communitySearch.hidden = !opening;

    searchToggle.classList.toggle(
        "active",
        opening
    );

    searchToggle.setAttribute(
        "aria-expanded",
        String(opening)
    );

    if (opening) {

        closeDesktopMenu();
        closeNotifications();

        searchInput?.focus();

    } else {

        if (searchInput) {
            searchInput.value = "";
        }

        if (searchClear) {
            searchClear.hidden = true;
        }

        clearTimeout(accountSearchTimer);

        accountSearchVersion++;

        if (accountResults) {
            accountResults.hidden = true;
            accountResults.innerHTML = "";
        }

        renderNotes();
    }
});


searchInput?.addEventListener("keydown", event => {

    if (event.key === "Escape") {
        closeSearch();
    }
});


/* =========================================
   COMMENT SUBMIT
========================================= */

notesFeed?.addEventListener("submit", async event => {

    const form = event.target.closest(".comment-form");

    if (!form) return;

    event.preventDefault();

    if (!currentUser) {
        alert("Please log in to comment.");
        return;
    }

    const noteId = form.dataset.commentForm;

    const input = form.querySelector(".comment-input");

    const submitButton = form.querySelector(".comment-submit");

    const text = input?.value.trim();

    if (!text) return;

    const note = allNotes.find(item => item.id === noteId);

    if (!note) return;

    submitButton.disabled = true;

    try {

        await addDoc(
            collection(db, "studyNotes", noteId, "comments"),
            {
                authorId: currentUser.uid,
                authorName: currentDisplayName,
                authorPhoto: currentPhotoURL || "",
                text,
                createdAt: serverTimestamp()
            }
        );

        await createNotification({
            recipientId: note.authorId,
            type: "comment",
            message: "commented on your note.",
            noteId
        });

        input.value = "";

    } catch (error) {

        console.error(
            "Comment submit error:",
            error
        );

        alert(
            "Could not post your comment. Please try again."
        );

    } finally {

        submitButton.disabled = false;
        input.focus();
    }
});


/* =========================================
   POST ACTIONS
========================================= */

notesFeed?.addEventListener("click", async event => {

    const button = event.target.closest(
        "button[data-action]"
    );

    if (!button) return;

    const action = button.dataset.action;

    const id = button.dataset.id;


    /* FOLLOW */

    if (action === "follow") {

        const authorId = button.dataset.authorId;

        if (!authorId) return;

        await followUser(authorId, button);

        return;
    }


    const note = allNotes.find(item => item.id === id);

    if (!note) return;


    /* SAVE */

    if (action === "save") {

        if (!currentUser) {
            alert("Please log in to save posts.");
            return;
        }

        const saved = getSavedNotes();

        const alreadySaved = saved.includes(id);

        const updated = alreadySaved
            ? saved.filter(noteId => noteId !== id)
            : [...saved, id];

        saveSavedNotes(updated);

        renderNotes();

        return;
    }


    /* LIKE */

    if (action === "like") {

        if (!currentUser) {
            alert("Please log in to like posts.");
            return;
        }

        const likedBy = Array.isArray(note.likedBy)
            ? note.likedBy
            : [];

        const alreadyLiked = likedBy.includes(currentUser.uid);

        button.disabled = true;

        try {

            await updateDoc(
                doc(db, "studyNotes", id),
                {
                    likedBy: alreadyLiked
                        ? arrayRemove(currentUser.uid)
                        : arrayUnion(currentUser.uid)
                }
            );

            if (!alreadyLiked) {

                await createNotification({
                    recipientId: note.authorId,
                    type: "like",
                    message: "liked your note.",
                    noteId: id
                });
            }

        } catch (error) {

            console.error("Like error:", error);

            alert(
                "Could not update like. Please try again."
            );

        } finally {

            button.disabled = false;
        }

        return;
    }


    /* ADVISE / COMMENTS */

    if (action === "advise") {

        if (openedComments.has(id)) {

            openedComments.delete(id);

            stopCommentListener(id);

        } else {

            openedComments.add(id);
        }

        renderNotes();

        if (openedComments.has(id)) {

            const panel = notesFeed.querySelector(
                `.comments-panel[data-comments-id="${CSS.escape(id)}"]`
            );

            panel?.querySelector(".comment-input")?.focus();
        }
    }

});


/* =========================================
   AUTH STATE
========================================= */

onAuthStateChanged(auth, async user => {

    currentUser = user;

    followingIds = new Set();

    currentDisplayName = "Zunio Learner";

    currentPhotoURL = "";


    /* STOP OLD LISTENERS */

    if (notificationUnsubscribe) {
        notificationUnsubscribe();
        notificationUnsubscribe = null;
    }

    if (profileUnsubscribe) {
        profileUnsubscribe();
        profileUnsubscribe = null;
    }


    if (user) {

        const accountKey = getSavedKey();


        /* MIGRATE SAVED NOTES */

        if (localStorage.getItem(accountKey) === null) {

            try {

                const old = JSON.parse(
                    localStorage.getItem("zunioSavedNotes") || "[]"
                );

                const ids = Array.isArray(old)
                    ? old.map(item =>
                        typeof item === "string"
                            ? item
                            : item?.id
                    ).filter(id => typeof id === "string")
                    : [];

                saveSavedNotes(ids);

            } catch {

                saveSavedNotes([]);
            }
        }


        /* LOAD PROFILE */

        try {

            const profileSnapshot = await getDoc(
                doc(db, "userProfiles", user.uid)
            );

            if (profileSnapshot.exists()) {

                const profile = profileSnapshot.data();

                userProfileCache.set(user.uid, {
                    uid: user.uid,
                    ...profile
                });

                currentDisplayName =
                    profile.displayName ||
                    profile.name ||
                    user.displayName ||
                    user.email?.split("@")[0] ||
                    "Zunio Learner";

                currentPhotoURL =
                    getProfilePhoto(profile) ||
                    user.photoURL ||
                    "";

                followingIds = new Set(
                    Array.isArray(profile.following)
                        ? profile.following
                        : []
                );

            } else {

                currentDisplayName =
                    user.displayName ||
                    user.email?.split("@")[0] ||
                    "Zunio Learner";

                currentPhotoURL = user.photoURL || "";
            }

        } catch (error) {

            console.error(
                "Profile loading error:",
                error
            );

            currentDisplayName =
                user.displayName ||
                user.email?.split("@")[0] ||
                "Zunio Learner";

            currentPhotoURL = user.photoURL || "";
        }


        /* =====================================
           PROFILE REALTIME LISTENER
        ===================================== */

        profileUnsubscribe = onSnapshot(
            doc(db, "userProfiles", user.uid),

            snapshot => {

                if (snapshot.exists()) {

                    const profile = snapshot.data();

                    userProfileCache.set(user.uid, {
                        uid: user.uid,
                        ...profile
                    });

                    currentDisplayName =
                        profile.displayName ||
                        profile.name ||
                        currentDisplayName;

                    currentPhotoURL =
                        getProfilePhoto(profile) ||
                        user.photoURL ||
                        "";

                    followingIds = new Set(
                        Array.isArray(profile.following)
                            ? profile.following
                            : []
                    );

                    updateHeaderAvatar();

                    renderNotes();
                }
            },

            error => {

                console.error(
                    "Profile listener error:",
                    error
                );
            }
        );


        /* LOAD NOTIFICATIONS */

        loadNotifications();

    } else {

        /* LOGGED OUT */

        openedComments.clear();

        commentListeners.forEach(unsubscribe => {
            unsubscribe();
        });

        commentListeners.clear();

        commentsCache.clear();

        userProfileCache.clear();
        userProfileRequests.clear();


        if (profileUnsubscribe) {
            profileUnsubscribe();
            profileUnsubscribe = null;
        }

        if (notificationUnsubscribe) {
            notificationUnsubscribe();
            notificationUnsubscribe = null;
        }


        if (notificationBadge) {
            notificationBadge.hidden = true;
        }

        if (notificationList) {

            notificationList.innerHTML = `
                <div class="notification-empty">
                    Log in to see notifications.
                </div>
            `;
        }
    }


    updateHeaderAvatar();

    renderNotes();
});


/* =========================================
   FIRESTORE NOTES LISTENER
========================================= */

const notesQuery = query(
    collection(db, "studyNotes"),
    orderBy("createdAt", "desc")
);


notesUnsubscribe = onSnapshot(
    notesQuery,

    snapshot => {

        allNotes = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        renderNotes();


        /* LOAD NOTE AUTHOR PROFILES */

        preloadUserProfiles(
            allNotes.map(note => note.authorId)
        ).then(() => {
            renderNotes();
        });


        /* SCROLL TO SHARED POST */

        if (window.location.hash.startsWith("#note-")) {

            requestAnimationFrame(() => {

                document
                    .querySelector(window.location.hash)
                    ?.scrollIntoView({
                        behavior: "smooth",
                        block: "center"
                    });
            });
        }
    },

    error => {

        console.error(
            "Loading community posts failed:",
            error
        );

        if (emptyState) {
            emptyState.hidden = true;
        }

        if (feedMessage) {

            feedMessage.textContent =
                "Could not load posts. Please check Firebase setup and Firestore rules.";

            feedMessage.style.display = "block";
        }
    }
);


/* =========================================
   OPEN PROFILE FROM POST
========================================= */

notesFeed?.addEventListener("click", event => {

    const creator = event.target.closest(
        ".post-creator-link"
    );

    if (!creator) return;

    const uid = creator.dataset.profileId;

    if (!uid) return;

    window.location.href =
        `profile.html?user=${encodeURIComponent(uid)}`;
});
