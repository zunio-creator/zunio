
/* =========================================
   ZUNIO — COMMUNITY
   Firebase + Like + Save + Follow + Comments
========================================= */

import { auth } from "./firebase-config.js";

import {
    getFirestore,
    collection,
    query,
    orderBy,
    onSnapshot,
    updateDoc,
    doc,
    getDoc,
    setDoc,
    arrayUnion,
    arrayRemove,
    addDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";


const db = getFirestore(auth.app);

// DOM
const notesFeed = document.getElementById("notesFeed");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");
const feedMessage = document.getElementById("feedMessage");
const emptyState = document.getElementById("emptyState");
const headerAvatar = document.getElementById("headerAvatar");

let allNotes = [];
let currentUser = null;
let currentDisplayName = "Zunio Learner";
let followingIds = new Set();

const openedComments = new Set();
const commentListeners = new Map();
const commentsCache = new Map();


// =========================================
// SAVED NOTES
// =========================================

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
            .map(item => typeof item === "string" ? item : item?.id)
            .filter(id => typeof id === "string" && id.length > 0);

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


// =========================================
// HELPERS
// =========================================

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function getInitial(name = "") {
    const cleanName = String(name).trim();
    return cleanName ? cleanName.charAt(0).toUpperCase() : "Z";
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


// =========================================
// HEADER PROFILE INITIAL
// =========================================

function updateHeaderAvatar() {
    if (!headerAvatar) return;

    headerAvatar.textContent = currentUser
        ? getInitial(currentDisplayName)
        : "?";

    headerAvatar.title = currentUser
        ? currentDisplayName
        : "My Profile";
}


// =========================================
// DESKTOP MENU
// =========================================

const desktopMenuBtn = document.getElementById("desktopMenuBtn");
const desktopDropdown = document.getElementById("desktopDropdown");

desktopMenuBtn?.addEventListener("click", event => {
    event.stopPropagation();

    const willOpen = desktopDropdown.hidden;

    desktopDropdown.hidden = !willOpen;

    desktopMenuBtn.setAttribute(
        "aria-expanded",
        String(willOpen)
    );
});

document.addEventListener("click", event => {
    if (
        desktopDropdown &&
        !desktopDropdown.hidden &&
        !event.target.closest(".desktop-menu-wrap")
    ) {
        desktopDropdown.hidden = true;
        desktopMenuBtn?.setAttribute("aria-expanded", "false");
    }
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape" && desktopDropdown) {
        desktopDropdown.hidden = true;
        desktopMenuBtn?.setAttribute("aria-expanded", "false");
    }
});


// =========================================
// ICONS
// =========================================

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


// =========================================
// FOLLOW STATUS
// =========================================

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

        // Create the profile document if it does not exist.
        await setDoc(
            profileRef,
            {
                uid: currentUser.uid,
                following: arrayUnion(authorId)
            },
            { merge: true }
        );

        followingIds.add(authorId);
        renderNotes();

    } catch (error) {
        console.error("Follow error:", error);
        alert("Could not follow this user. Please try again.");

    } finally {
        button.disabled = false;
    }
}


// =========================================
// COMMENTS RENDER
// =========================================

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
        const authorName = comment.authorName || "Zunio learner";

        return `
            <div class="comment-item">
                <div class="comment-avatar">
                    ${escapeHTML(getInitial(authorName))}
                </div>

                <div class="comment-body">
                    <strong class="comment-author">
                        ${escapeHTML(authorName)}
                    </strong>

                    <p class="comment-text">
                        ${escapeHTML(comment.text || "")}
                    </p>

                    <small class="comment-date">
                        ${escapeHTML(formatCommentDate(comment.createdAt))}
                    </small>
                </div>
            </div>
        `;
    }).join("");
}


// =========================================
// COMMENT LISTENERS
// =========================================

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
        },

        error => {
            console.error("Comment loading error:", error);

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


// =========================================
// COMMENT PANEL
// =========================================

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
                <p class="no-comments">Loading comments...</p>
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


// =========================================
// RENDER POST
// =========================================

function renderNote(note) {
    const likedBy = Array.isArray(note.likedBy)
        ? note.likedBy
        : [];

    const isLiked = currentUser
        ? likedBy.includes(currentUser.uid)
        : false;

    const saved = isSaved(note.id);

    const authorName = note.authorName || "Zunio learner";
    const author = escapeHTML(authorName);

    const title = escapeHTML(note.title || "");
    const content = escapeHTML(note.content || "");
    const date = formatDate(note.createdAt);

    const isOwnPost = Boolean(
        currentUser && note.authorId === currentUser.uid
    );

    const alreadyFollowing = isFollowing(note.authorId);

    let followButton = "";

    if (!isOwnPost && !alreadyFollowing && note.authorId) {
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

    let attachment = "";

    // IMAGE
    if (note.fileUrl && note.fileType === "image") {
        attachment = `
            <img
                class="post-image"
                src="${escapeHTML(note.fileUrl)}"
                alt="Study attachment"
                loading="lazy"
            >
        `;
    }

    // PDF
    else if (note.fileUrl && note.fileType === "pdf") {
        attachment = `
            <div class="pdf-card">
                <div class="pdf-icon">PDF</div>

                <div class="pdf-info">
                    <strong>
                        ${escapeHTML(note.fileName || "Study document")}
                    </strong>

                    <a
                        href="${escapeHTML(note.fileUrl)}"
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

                <div class="post-avatar">
                    ${escapeHTML(getInitial(authorName))}
                </div>

                <div class="post-author">
                    <strong>${author}</strong>
                    <small>${escapeHTML(date)}</small>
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

                ${title ? `
                    <h3 class="post-title">${title}</h3>
                ` : ""}

                ${content ? `
                    <p class="post-text">${content}</p>
                ` : ""}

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


// =========================================
// RENDER FEED
// =========================================

function renderNotes() {
    if (!notesFeed) return;

    const searchTerm = (
        searchInput?.value || ""
    ).trim().toLowerCase();

    const sortOrder = sortSelect?.value || "newest";

    const filtered = allNotes.filter(note => {
        const searchableText = [
            note.title,
            note.content,
            note.authorName,
            note.fileName
        ].join(" ").toLowerCase();

        return searchableText.includes(searchTerm);
    });

    filtered.sort((a, b) => {
        const timeA = a.createdAt?.toMillis?.() || 0;
        const timeB = b.createdAt?.toMillis?.() || 0;

        return sortOrder === "oldest"
            ? timeA - timeB
            : timeB - timeA;
    });

    notesFeed.innerHTML = filtered
        .map(renderNote)
        .join("");

    if (feedMessage) {
        feedMessage.textContent = filtered.length
            ? `${filtered.length} post${filtered.length === 1 ? "" : "s"}`
            : "";
    }

    if (emptyState) {
        emptyState.hidden = filtered.length !== 0;
    }

    syncCommentListeners();
}


// =========================================
// SEARCH + SORT
// =========================================

searchInput?.addEventListener("input", renderNotes);
sortSelect?.addEventListener("change", renderNotes);


// =========================================
// COMMENT SUBMIT
// =========================================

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
                text,
                createdAt: serverTimestamp()
            }
        );

        input.value = "";

    } catch (error) {
        console.error("Comment submit error:", error);
        alert("Could not post your comment. Please try again.");

    } finally {
        submitButton.disabled = false;
        input.focus();
    }
});


// =========================================
// POST ACTIONS
// =========================================

notesFeed?.addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    // FOLLOW
    if (action === "follow") {
        const authorId = button.dataset.authorId;

        if (!authorId) return;

        await followUser(authorId, button);
        return;
    }

    const note = allNotes.find(item => item.id === id);
    if (!note) return;

    // SAVE / BOOKMARK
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

    // LIKE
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

        } catch (error) {
            console.error("Like error:", error);
            alert("Could not update like. Please try again.");

        } finally {
            button.disabled = false;
        }

        return;
    }

    // ADVISE / COMMENTS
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


// =========================================
// AUTH STATE
// =========================================

onAuthStateChanged(auth, async user => {
    currentUser = user;
    followingIds = new Set();
    currentDisplayName = "Zunio Learner";

    if (user) {
        const accountKey = getSavedKey();

        // Migrate legacy saved notes
        if (localStorage.getItem(accountKey) === null) {
            try {
                const old = JSON.parse(
                    localStorage.getItem("zunioSavedNotes") || "[]"
                );

                const ids = Array.isArray(old)
                    ? old.map(item =>
                        typeof item === "string" ? item : item?.id
                    ).filter(id => typeof id === "string")
                    : [];

                saveSavedNotes(ids);

            } catch {
                saveSavedNotes([]);
            }
        }

        try {
            const profileSnapshot = await getDoc(
                doc(db, "userProfiles", user.uid)
            );

            if (profileSnapshot.exists()) {
                const profile = profileSnapshot.data();

                currentDisplayName =
                    profile.displayName ||
                    profile.name ||
                    user.displayName ||
                    user.email?.split("@")[0] ||
                    "Zunio Learner";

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
            }

        } catch (error) {
            console.error("Profile loading error:", error);

            currentDisplayName =
                user.displayName ||
                user.email?.split("@")[0] ||
                "Zunio Learner";
        }

    } else {
        // Close open comment listeners after logout
        openedComments.clear();

        commentListeners.forEach(unsubscribe => unsubscribe());
        commentListeners.clear();
        commentsCache.clear();
    }

    updateHeaderAvatar();
    renderNotes();
});


// =========================================
// FIRESTORE NOTES LISTENER
// =========================================

const notesQuery = query(
    collection(db, "studyNotes"),
    orderBy("createdAt", "desc")
);

onSnapshot(
    notesQuery,

    snapshot => {
        allNotes = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        renderNotes();

        // Scroll to a shared post if URL has a post hash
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
        console.error("Loading community posts failed:", error);

        if (feedMessage) {
            feedMessage.textContent =
                "Could not load posts. Please check Firebase setup and Firestore rules.";
        }
    }
);


/* =========================================
   SEARCH ICON TOGGLE
========================================= */

const searchToggle = document.getElementById("searchToggle");
const communitySearch = document.getElementById("communitySearch");

if (searchToggle && communitySearch && searchInput) {

    searchToggle.addEventListener("click", () => {

        const opening = communitySearch.hidden;

        communitySearch.hidden = !opening;

        searchToggle.classList.toggle("active", opening);

        searchToggle.setAttribute(
            "aria-expanded",
            String(opening)
        );

        if (opening) {
            searchInput.focus();
        } else {
            searchInput.value = "";
            searchInput.dispatchEvent(
                new Event("input", { bubbles: true })
            );
        }

    });

    searchInput.addEventListener("keydown", event => {

        if (event.key === "Escape") {

            communitySearch.hidden = true;
            searchToggle.classList.remove("active");

            searchToggle.setAttribute("aria-expanded", "false");

            searchInput.blur();

        }

    });

}
