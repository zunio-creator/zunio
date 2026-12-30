
/* =====================================================
   ZUNIO SCHOLARSHIP PAGE
   Firebase Authentication + Firestore
   Search + Filter + Bookmark + Scroll Reveal
===================================================== */

import { auth, db } from "../JS/firebase-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";

import {
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";


/* =====================================================
   LOGIN STATUS + NAV BUTTON
===================================================== */

const scholarNavBtn =
    document.getElementById("scholarNavBtn");

onAuthStateChanged(auth, (user) => {

    if (!scholarNavBtn) return;

    if (user) {

        scholarNavBtn.textContent = "Back";
        scholarNavBtn.href = "../index.html";

        scholarNavBtn.onclick = (event) => {
            event.preventDefault();

            if (window.history.length > 1) {
                window.history.back();
            } else {
                window.location.href = "../index.html";
            }
        };

    } else {

        scholarNavBtn.textContent = "Get Started";
        scholarNavBtn.href = "login.html";
        scholarNavBtn.onclick = null;

    }

});


/* =====================================================
   SCROLL REVEAL
===================================================== */

let revealObserver = new IntersectionObserver(
    (entries, observer) => {

        entries.forEach((entry) => {

            if (entry.isIntersecting) {
                entry.target.classList.add("show");
                observer.unobserve(entry.target);
            }

        });

    },
    { threshold: 0.12 }
);

function observeRevealElements() {

    document.querySelectorAll(".reveal:not(.show)")
        .forEach((element) => {
            revealObserver.observe(element);
        });

}

observeRevealElements();


/* =====================================================
   ELEMENTS
===================================================== */

const scholarshipGrid =
    document.getElementById("scholarshipGrid");

const searchInput =
    document.getElementById("scholarshipSearch");

const levelFilter =
    document.getElementById("levelFilter");

const fundingFilter =
    document.getElementById("fundingFilter");

const noResults =
    document.getElementById("noResults");


let allScholarships = [];


/* =====================================================
   SAFE HTML
===================================================== */

function escapeHTML(value = "") {

    return String(value).replace(/[&<>"']/g, (char) => {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[char];

    });

}


function safeWebsite(value = "") {

    try {

        const url = new URL(value);

        if (
            url.protocol === "https:" ||
            url.protocol === "http:"
        ) {
            return escapeHTML(url.href);
        }

    } catch (error) {
        return "#";
    }

    return "#";

}


/* =====================================================
   DATE FORMAT
===================================================== */

function formatDeadline(value) {

    if (!value) return "Not specified";

    let date;

    if (value.toDate) {
        date = value.toDate();
    } else {
        date = new Date(value);
    }

    if (isNaN(date.getTime())) {
        return "Not specified";
    }

    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });

}


function isExpired(value) {

    if (!value) return false;

    const date = value.toDate
        ? value.toDate()
        : new Date(value);

    if (isNaN(date.getTime())) return false;

    date.setHours(23, 59, 59, 999);

    return date < new Date();

}


/* =====================================================
   ORGANIZATION LOGO
===================================================== */

function getInitials(name = "") {

    return String(name)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(word => word.charAt(0).toUpperCase())
        .join("") || "SC";

}


/* =====================================================
   SCHOLARSHIP CARD
===================================================== */

function createScholarshipCard(item) {

    const data = item.data;

    const title =
        escapeHTML(data.title || "Untitled Scholarship");

    const organization =
        escapeHTML(data.organization || "Organization");

    const description =
        escapeHTML(data.description || "");

    const level =
        escapeHTML(data.level || "");

    const funding =
        escapeHTML(data.funding || "");

    const amount =
        escapeHTML(data.amount || "Not specified");

    const deadline =
        escapeHTML(formatDeadline(data.deadline));

    const website =
        safeWebsite(data.website || "");

    const initials =
        escapeHTML(getInitials(data.organization));

    const expired =
        isExpired(data.deadline);

    const status =
        expired ? "EXPIRED" : "OPEN";

    const statusClass =
        expired ? "closed" : "open";

    const fundingLabel = {
        "fully-funded": "Fully Funded",
        "partial": "Partial Funding"
    }[data.funding] || data.funding || "Not specified";

    const levelLabel = {
        "undergraduate": "Undergraduate",
        "masters": "Master's",
        "phd": "PhD"
    }[data.level] || data.level || "Not specified";

    const logoColors = [
        "orange",
        "purple",
        "blue",
        "green"
    ];

    const colorIndex =
        Math.abs(item.id.split("").reduce(
            (total, char) => total + char.charCodeAt(0),
            0
        )) % logoColors.length;

    const logoColor = logoColors[colorIndex];

    return `

        <article
            class="scholarship-card reveal"
            data-id="${escapeHTML(item.id)}"
            data-level="${escapeHTML(data.level || "")}"
            data-funding="${escapeHTML(data.funding || "")}"
            data-name="${title.toLowerCase()}"
        >

            <div class="card-top-row">

                <span class="status ${statusClass}">
                    ● ${status}
                </span>

                <span
                    class="bookmark"
                    role="button"
                    tabindex="0"
                    aria-label="Bookmark scholarship"
                >
                    ♡
                </span>

            </div>

            <div class="organization">

                <div class="org-logo ${logoColor}">
                    ${initials}
                </div>

                <div>

                    <small>${organization}</small>

                    <h3>${title}</h3>

                </div>

            </div>

            <p class="description">
                ${description}
            </p>

            <div class="scholar-info">

                <div>
                    <span>Funding</span>
                    <strong>${escapeHTML(fundingLabel)}</strong>
                </div>

                <div>
                    <span>Level</span>
                    <strong>${escapeHTML(levelLabel)}</strong>
                </div>

                <div>
                    <span>Deadline</span>
                    <strong>${deadline}</strong>
                </div>

            </div>

            <div class="card-footer">

                <div class="amount">

                    <small>VALUE</small>

                    <strong>${amount}</strong>

                </div>

                <a
                    href="${website}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="website-btn"
                >
                    Official Website
                    <span>↗</span>
                </a>

            </div>

        </article>

    `;

}


/* =====================================================
   DISPLAY SCHOLARSHIPS
===================================================== */

function displayScholarships() {

    if (!scholarshipGrid) return;

    scholarshipGrid.innerHTML = "";

    if (allScholarships.length === 0) {

        scholarshipGrid.innerHTML = "";

        if (noResults) {
            noResults.textContent =
                "No scholarships available yet.";

            noResults.style.display = "block";
        }

        return;
    }

    allScholarships.forEach((item) => {

        scholarshipGrid.insertAdjacentHTML(
            "beforeend",
            createScholarshipCard(item)
        );

    });

    observeRevealElements();

    filterScholarships();

}


/* =====================================================
   SEARCH + FILTER
===================================================== */

function filterScholarships() {

    const search =
        (searchInput?.value || "")
            .toLowerCase()
            .trim();

    const selectedLevel =
        levelFilter?.value || "all";

    const selectedFunding =
        fundingFilter?.value || "all";

    let visibleCount = 0;

    document.querySelectorAll(".scholarship-card")
        .forEach((card) => {

            const name =
                (card.dataset.name || "").toLowerCase();

            const level =
                card.dataset.level;

            const funding =
                card.dataset.funding;

            const matchesSearch =
                name.includes(search);

            const matchesLevel =
                selectedLevel === "all" ||
                level === selectedLevel;

            const matchesFunding =
                selectedFunding === "all" ||
                funding === selectedFunding;

            const visible =
                matchesSearch &&
                matchesLevel &&
                matchesFunding;

            card.style.display = visible ? "" : "none";

            if (visible) visibleCount++;

        });

    if (noResults) {

        noResults.textContent = "No scholarships found.";

        noResults.style.display =
            visibleCount === 0 ? "block" : "none";

    }

}


searchInput?.addEventListener(
    "input",
    filterScholarships
);

levelFilter?.addEventListener(
    "change",
    filterScholarships
);

fundingFilter?.addEventListener(
    "change",
    filterScholarships
);


/* =====================================================
   BOOKMARK
===================================================== */

function toggleBookmark(bookmark) {

    bookmark.classList.toggle("saved");

    bookmark.textContent =
        bookmark.classList.contains("saved")
            ? "♥"
            : "♡";

}

scholarshipGrid?.addEventListener("click", (event) => {

    const bookmark = event.target.closest(".bookmark");

    if (!bookmark) return;

    toggleBookmark(bookmark);

});

scholarshipGrid?.addEventListener("keydown", (event) => {

    const bookmark = event.target.closest(".bookmark");

    if (!bookmark) return;

    if (event.key === "Enter" || event.key === " ") {

        event.preventDefault();

        toggleBookmark(bookmark);

    }

});


/* =====================================================
   FIRESTORE REALTIME DATA
===================================================== */

function loadScholarships() {

    if (!scholarshipGrid) return;

    scholarshipGrid.innerHTML =
        "<p>Loading scholarships...</p>";

    onSnapshot(
        collection(db, "scholarships"),

        (snapshot) => {

            allScholarships = [];

            snapshot.forEach((document) => {

                const data = document.data();

                // Only published scholarships appear publicly
                if (data.status === "published") {

                    allScholarships.push({
                        id: document.id,
                        data
                    });

                }

            });

            displayScholarships();

        },

        (error) => {

            console.error(
                "Scholarship loading error:",
                error
            );

            scholarshipGrid.innerHTML =
                "<p>Unable to load scholarships. Please try again later.</p>";

        }

    );

}

loadScholarships();


/* =====================================================
   SMOOTH ANCHOR LINKS
===================================================== */

document.querySelectorAll('a[href^="#"]')
    .forEach((link) => {

        link.addEventListener("click", function (event) {

            const targetId =
                this.getAttribute("href");

            if (targetId === "#") return;

            const target =
                document.querySelector(targetId);

            if (!target) return;

            event.preventDefault();

            target.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

        });

    });
