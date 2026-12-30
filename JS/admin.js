
/* =========================================
   ZUNIO ADMIN DASHBOARD
   Firebase Authentication + Firestore
   Scholarship CRUD + Users + Analytics
========================================= */

import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";

import {
    collection,
    doc,
    getDoc,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";


/* =========================================
   ELEMENTS
========================================= */

const accessMessage = document.getElementById("accessMessage");
const dashboardContent = document.getElementById("dashboardContent");

const scholarshipTable = document.getElementById("scholarshipTable");
const recentScholarships = document.getElementById("recentScholarships");
const userTable = document.getElementById("userTable");
const adminTable = document.getElementById("adminTable");

const modal = document.getElementById("scholarshipModal");
const scholarshipForm = document.getElementById("scholarshipForm");


/* =========================================
   GLOBAL VARIABLES
========================================= */

let currentUser = null;
let currentRole = "";

let scholarships = [];
let users = [];

let unsubscribeScholarships = null;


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


function showToast(message) {

    const toast = document.getElementById("toast");

    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    setTimeout(() => {
        toast.classList.remove("show");
    }, 2800);

}


function formatDate(value) {

    if (!value) return "—";

    if (typeof value === "string") {
        return value;
    }

    if (value?.toDate) {
        return value.toDate().toLocaleDateString();
    }

    return "—";

}


function setText(id, value) {

    const element = document.getElementById(id);

    if (element) {
        element.textContent = value;
    }

}


function showAccessMessage(message) {

    if (accessMessage) {
        accessMessage.textContent = message;
        accessMessage.classList.remove("hidden");
    }

    dashboardContent?.classList.add("hidden");

}


function showDashboard() {

    accessMessage?.classList.add("hidden");
    dashboardContent?.classList.remove("hidden");

}


/* =========================================
   AUTH + ADMIN PERMISSION
========================================= */

console.log("================================");
console.log("ZUNIO ADMIN JS LOADED");
console.log("Firebase Project:", db.app.options.projectId);
console.log("================================");


onAuthStateChanged(auth, async user => {

    console.log("AUTH STATE CALLBACK");

    currentUser = user;

    // Stop previous listener
    if (unsubscribeScholarships) {
        unsubscribeScholarships();
        unsubscribeScholarships = null;
    }

    currentRole = "";

    dashboardContent?.classList.add("hidden");
    accessMessage?.classList.remove("hidden");

    // Check login
    if (!user) {

        console.log("USER NOT LOGGED IN");

        showAccessMessage(
            "Please sign in with an administrator account."
        );

        if (accessMessage) {
            accessMessage.innerHTML =
                'Please sign in with an administrator account. <a href="login.html">Go to Login</a>';
        }

        return;
    }


    console.log("CURRENT LOGIN UID:", user.uid);
    console.log("CURRENT LOGIN EMAIL:", user.email);

    try {

        // Step 1: Get admin document
        console.log("STEP 1: Creating admin reference");

        const adminRef = doc(db, "admins", user.uid);

        console.log("ADMIN DOCUMENT PATH:", adminRef.path);

        // Step 2: Read own admin document
        console.log("STEP 2: Reading admin document");

        const adminSnap = await getDoc(adminRef);

        console.log("STEP 3: Admin document received");

        console.log(
            "ADMIN DOCUMENT EXISTS:",
            adminSnap.exists()
        );


        if (!adminSnap.exists()) {

            showAccessMessage(
                "Access denied. Admin document not found."
            );

            console.error("ADMIN DOCUMENT NOT FOUND");

            return;
        }


        // Step 3: Verify admin data
        const adminData = adminSnap.data();

        console.log("ADMIN DOCUMENT DATA:", adminData);


        if (
            adminData.uid !== user.uid ||
            adminData.active !== true ||
            !["admin", "superadmin"].includes(adminData.role)
        ) {

            showAccessMessage(
                "Access denied. Admin account is inactive or invalid."
            );

            console.error("ADMIN VALIDATION FAILED");

            return;
        }


        // Step 4: Admin verified
        currentRole = adminData.role;

        console.log("ADMIN VERIFIED SUCCESSFULLY");
        console.log("CURRENT ROLE:", currentRole);


        showDashboard();


        // Sidebar information
        setText(
            "sidebarName",
            user.displayName || user.email || "Admin"
        );

        setText(
            "sidebarRole",
            currentRole === "superadmin"
                ? "Super Admin"
                : "Administrator"
        );


        // Super Admin only menu
        document.querySelectorAll(".superadmin-only")
            .forEach(item => {

                item.classList.toggle(
                    "hidden",
                    currentRole !== "superadmin"
                );

            });


        // Step 5: Load dashboard data
        console.log("STEP 5: Loading dashboard data");

        startScholarshipListener();

        loadUsers();

        if (currentRole === "superadmin") {
            loadAdmins();
        }

        console.log("DASHBOARD INITIALIZATION FINISHED");


    } catch (error) {

        console.error("ADMIN ACCESS ERROR:", error);
        console.error("ERROR CODE:", error.code);
        console.error("ERROR MESSAGE:", error.message);

        currentRole = "";

        showAccessMessage(
            "Unable to verify administrator access: " +
            error.message
        );

    }

});


/* =========================================
   NAVIGATION
========================================= */

const sectionTitles = {

    overview: "Dashboard Overview",
    scholarships: "Scholarship Management",
    users: "User Management",
    analytics: "Analytics & Reports",
    settings: "Website Settings",
    admins: "Admin Management"

};


function openSection(name) {

    if (
        name === "admins" &&
        currentRole !== "superadmin"
    ) {

        showToast(
            "Only Super Admin can access this section."
        );

        return;
    }


    document.querySelectorAll(".dashboard-section")
        .forEach(section => {
            section.classList.remove("active");
        });


    document.querySelectorAll(".nav-item")
        .forEach(button => {
            button.classList.remove("active");
        });


    document.getElementById(`section-${name}`)
        ?.classList.add("active");


    document.querySelector(
        `.nav-item[data-section="${name}"]`
    )?.classList.add("active");


    setText(
        "pageTitle",
        sectionTitles[name] || "Dashboard"
    );


    document.getElementById("sidebar")
        ?.classList.remove("open");

}


document.querySelectorAll(".nav-item")
    .forEach(button => {

        button.addEventListener("click", () => {

            openSection(button.dataset.section);

        });

    });


document.querySelectorAll("[data-go]")
    .forEach(button => {

        button.addEventListener("click", () => {

            openSection(button.dataset.go);

        });

    });


document.getElementById("menuToggle")
    ?.addEventListener("click", () => {

        document.getElementById("sidebar")
            ?.classList.toggle("open");

    });


/* =========================================
   SCHOLARSHIP REALTIME
========================================= */

function startScholarshipListener() {

    console.log("Starting scholarship listener...");

    const scholarshipRef = collection(db, "scholarships");

    unsubscribeScholarships = onSnapshot(

        scholarshipRef,

        snapshot => {

            console.log(
                "Scholarship records:",
                snapshot.size
            );

            scholarships = snapshot.docs.map(item => ({
                id: item.id,
                ...item.data()
            }));

            renderScholarships();

            updateDashboardStats();

        },

        error => {

            console.error(
                "Scholarship loading error:",
                error
            );

            if (scholarshipTable) {

                scholarshipTable.innerHTML = `
                    <tr>
                        <td colspan="6">
                            Unable to load scholarships.
                            ${escapeHTML(error.message)}
                        </td>
                    </tr>
                `;

            }

        }

    );

}


/* =========================================
   RENDER SCHOLARSHIPS
========================================= */

function renderScholarships() {

    if (!scholarshipTable) return;


    const search = (
        document.getElementById("scholarshipSearch")?.value || ""
    ).toLowerCase();


    const statusFilter =
        document.getElementById("scholarshipStatusFilter")?.value || "all";


    const filtered = scholarships.filter(item => {

        const matchesSearch =
            `${item.title || ""} ${item.organization || ""}`
                .toLowerCase()
                .includes(search);

        const matchesStatus =
            statusFilter === "all" ||
            item.status === statusFilter;

        return matchesSearch && matchesStatus;

    });


    if (!filtered.length) {

        scholarshipTable.innerHTML = `
            <tr>
                <td colspan="6">No scholarships found.</td>
            </tr>
        `;

    } else {

        scholarshipTable.innerHTML = filtered.map(item => `

            <tr>

                <td>
                    <strong>
                        ${escapeHTML(item.title || "Untitled")}
                    </strong>

                    <br>

                    <small>
                        ${escapeHTML(item.organization || "")}
                    </small>
                </td>

                <td>
                    ${escapeHTML(item.level || "—")}
                </td>

                <td>
                    ${escapeHTML(item.funding || "—")}
                </td>

                <td>
                    ${escapeHTML(formatDate(item.deadline))}
                </td>

                <td>
                    <span class="badge-status ${
                        item.status === "published"
                            ? "published"
                            : "draft"
                    }">
                        ${escapeHTML(item.status || "draft")}
                    </span>
                </td>

                <td>
                    <div class="action-group">

                        <button
                            class="action-btn"
                            data-edit="${escapeHTML(item.id)}">
                            Edit
                        </button>

                        <button
                            class="action-btn delete"
                            data-delete="${escapeHTML(item.id)}">
                            Delete
                        </button>

                    </div>
                </td>

            </tr>

        `).join("");

    }


    renderRecentScholarships();

}


/* =========================================
   RECENT SCHOLARSHIPS
========================================= */

function renderRecentScholarships() {

    if (!recentScholarships) return;

    const recent = [...scholarships].slice(0, 5);


    if (!recent.length) {

        recentScholarships.innerHTML = `
            <tr>
                <td colspan="4">
                    No scholarship records yet.
                </td>
            </tr>
        `;

        return;
    }


    recentScholarships.innerHTML = recent.map(item => `

        <tr>

            <td>
                <strong>
                    ${escapeHTML(item.title || "Untitled")}
                </strong>
            </td>

            <td>
                ${escapeHTML(item.level || "—")}
            </td>

            <td>
                ${escapeHTML(item.funding || "—")}
            </td>

            <td>
                <span class="badge-status ${
                    item.status === "published"
                        ? "published"
                        : "draft"
                }">
                    ${escapeHTML(item.status || "draft")}
                </span>
            </td>

        </tr>

    `).join("");

}


/* =========================================
   SCHOLARSHIP SEARCH + FILTER
========================================= */

document.getElementById("scholarshipSearch")
    ?.addEventListener("input", renderScholarships);


document.getElementById("scholarshipStatusFilter")
    ?.addEventListener("change", renderScholarships);


/* =========================================
   ADD / EDIT MODAL
========================================= */

function openModal(item = null) {

    if (!scholarshipForm || !modal) return;

    scholarshipForm.reset();


    setText(
        "modalTitle",
        item ? "Edit Scholarship" : "Add Scholarship"
    );


    const idField = document.getElementById("scholarshipId");

    if (idField) {
        idField.value = item?.id || "";
    }


    if (item) {

        document.getElementById("fieldTitle").value =
            item.title || "";

        document.getElementById("fieldOrganization").value =
            item.organization || "";

        document.getElementById("fieldDescription").value =
            item.description || "";

        document.getElementById("fieldLevel").value =
            item.level || "undergraduate";

        document.getElementById("fieldFunding").value =
            item.funding || "fully-funded";


        const deadline = item.deadline;

        let deadlineValue = "";

        if (typeof deadline === "string") {

            deadlineValue = deadline;

        } else if (deadline?.toDate) {

            deadlineValue = deadline.toDate()
                .toISOString()
                .slice(0, 10);

        }


        document.getElementById("fieldDeadline").value =
            deadlineValue;


        document.getElementById("fieldAmount").value =
            item.amount || "";

        document.getElementById("fieldWebsite").value =
            item.website || "";

        document.getElementById("fieldStatus").value =
            item.status || "draft";

    } else {

        document.getElementById("fieldStatus").value = "draft";

    }


    modal.classList.add("show");

}


function closeModal() {

    modal?.classList.remove("show");

}


document.getElementById("addScholarshipBtn")
    ?.addEventListener("click", () => {

        if (!currentRole) return;

        openModal();

    });


document.getElementById("closeModal")
    ?.addEventListener("click", closeModal);


document.getElementById("cancelModal")
    ?.addEventListener("click", closeModal);


modal?.addEventListener("click", event => {

    if (event.target === modal) {
        closeModal();
    }

});


/* =========================================
   SAVE SCHOLARSHIP
========================================= */

scholarshipForm?.addEventListener("submit", async event => {

    event.preventDefault();


    if (
        !currentUser ||
        !["admin", "superadmin"].includes(currentRole)
    ) {

        showToast("You are not authorized.");

        return;
    }


    const id =
        document.getElementById("scholarshipId").value;

    const title =
        document.getElementById("fieldTitle").value.trim();

    const organization =
        document.getElementById("fieldOrganization").value.trim();

    const description =
        document.getElementById("fieldDescription").value.trim();

    const website =
        document.getElementById("fieldWebsite").value.trim();


    if (!title || !organization || !description) {

        showToast("Please fill in all required fields.");

        return;
    }


    // Validate website
    if (website) {

        try {

            const parsed = new URL(website);

            if (
                !["http:", "https:"].includes(parsed.protocol)
            ) {
                throw new Error("Invalid URL");
            }

        } catch {

            showToast("Please enter a valid website URL.");

            return;
        }

    }


    const scholarshipData = {

        title,
        organization,
        description,

        level:
            document.getElementById("fieldLevel").value,

        funding:
            document.getElementById("fieldFunding").value,

        deadline:
            document.getElementById("fieldDeadline").value,

        amount:
            document.getElementById("fieldAmount").value.trim(),

        website,

        status:
            document.getElementById("fieldStatus").value,

        updatedAt: serverTimestamp()

    };


    const saveButton =
        document.getElementById("saveScholarshipBtn");


    if (saveButton) {

        saveButton.disabled = true;
        saveButton.textContent = "Saving...";

    }


    try {

        if (id) {

            await updateDoc(
                doc(db, "scholarships", id),
                scholarshipData
            );

            showToast("Scholarship updated successfully.");

        } else {

            scholarshipData.createdAt = serverTimestamp();

            scholarshipData.createdBy = currentUser.uid;

            await addDoc(
                collection(db, "scholarships"),
                scholarshipData
            );

            showToast("Scholarship added successfully.");

        }


        closeModal();


    } catch (error) {

        console.error("Scholarship save error:", error);

        showToast("Save failed: " + error.message);

    } finally {

        if (saveButton) {

            saveButton.disabled = false;
            saveButton.textContent = "Save Scholarship";

        }

    }

});


/* =========================================
   EDIT / DELETE ACTIONS
========================================= */

scholarshipTable?.addEventListener("click", async event => {

    const editButton =
        event.target.closest("[data-edit]");

    const deleteButton =
        event.target.closest("[data-delete]");


    // EDIT
    if (editButton) {

        if (!currentRole) return;

        const item = scholarships.find(
            scholarship =>
                scholarship.id === editButton.dataset.edit
        );

        if (item) {
            openModal(item);
        }

    }


    // DELETE
    if (deleteButton) {

        if (
            !["admin", "superadmin"].includes(currentRole)
        ) return;


        const id = deleteButton.dataset.delete;

        const item = scholarships.find(
            scholarship => scholarship.id === id
        );

        if (!item) return;


        const confirmed = confirm(
            `Delete "${item.title || "this scholarship"}"? This cannot be undone.`
        );

        if (!confirmed) return;


        try {

            await deleteDoc(
                doc(db, "scholarships", id)
            );

            showToast("Scholarship deleted.");

        } catch (error) {

            console.error("Delete error:", error);

            showToast("Delete failed: " + error.message);

        }

    }

});


/* =========================================
   DASHBOARD STATS + ANALYTICS
========================================= */

function updateDashboardStats() {

    const total = scholarships.length;

    const published = scholarships.filter(
        s => s.status === "published"
    ).length;

    const drafts = scholarships.filter(
        s => s.status === "draft"
    ).length;


    setText("totalScholarships", total);

    setText("publishedScholarships", published);

    setText("draftScholarships", drafts);


    setText("analyticsTotal", total);

    setText("analyticsPublished", published);

    setText("analyticsDrafts", drafts);


    const publishedPercent = total
        ? Math.round(published / total * 100)
        : 0;

    const draftPercent = total
        ? Math.round(drafts / total * 100)
        : 0;


    const publishedBar =
        document.getElementById("publishedBar");

    const draftBar =
        document.getElementById("draftBar");


    if (publishedBar) {
        publishedBar.style.width =
            `${publishedPercent}%`;
    }

    if (draftBar) {
        draftBar.style.width =
            `${draftPercent}%`;
    }


    setText("publishedPercent", `${publishedPercent}%`);

    setText("draftPercent", `${draftPercent}%`);

}


/* =========================================
   USER MANAGEMENT
========================================= */

async function loadUsers() {

    console.log("Loading users...");

    try {

        const snapshot = await getDocs(
            collection(db, "userProfiles")
        );


        users = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));


        console.log("Users loaded:", users.length);


        renderUsers();

        setText("totalUsers", users.length);

        setText("analyticsUsers", users.length);


    } catch (error) {

        console.error("User loading error:", error);

        if (userTable) {

            userTable.innerHTML = `
                <tr>
                    <td colspan="4">
                        Unable to load users.
                        ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;

        }

    }

}


function renderUsers() {

    if (!userTable) return;


    const search = (
        document.getElementById("userSearch")?.value || ""
    ).toLowerCase();


    const filtered = users.filter(user => {

        const content = [

            user.displayName,
            user.email,
            user.accountId,
            user.uid

        ].join(" ").toLowerCase();

        return content.includes(search);

    });


    if (!filtered.length) {

        userTable.innerHTML = `
            <tr>
                <td colspan="4">No users found.</td>
            </tr>
        `;

        return;
    }


    userTable.innerHTML = filtered.map(user => `

        <tr>

            <td>
                <strong>
                    ${escapeHTML(user.displayName || "Unnamed User")}
                </strong>
            </td>

            <td>
                ${escapeHTML(user.email || "—")}
            </td>

            <td>
                ${escapeHTML(user.accountId || "—")}
            </td>

            <td>
                ${escapeHTML(user.uid || user.id)}
            </td>

        </tr>

    `).join("");

}


document.getElementById("userSearch")
    ?.addEventListener("input", renderUsers);


/* =========================================
   ADMIN MANAGEMENT
========================================= */

async function loadAdmins() {

    if (currentRole !== "superadmin") return;

    if (!adminTable) return;


    console.log("Loading admin accounts...");


    try {

        const snapshot = await getDocs(
            collection(db, "admins")
        );


        console.log("Admin accounts:", snapshot.size);


        if (snapshot.empty) {

            adminTable.innerHTML = `
                <tr>
                    <td colspan="3">
                        No administrator records found.
                    </td>
                </tr>
            `;

            return;
        }


        adminTable.innerHTML = snapshot.docs.map(item => {

            const data = item.data();

            return `

                <tr>

                    <td>
                        ${escapeHTML(data.uid || item.id)}
                    </td>

                    <td>
                        ${escapeHTML(data.role || "—")}
                    </td>

                    <td>

                        <span class="badge-status ${
                            data.active === true
                                ? "published"
                                : "draft"
                        }">

                            ${data.active === true
                                ? "Active"
                                : "Inactive"}

                        </span>

                    </td>

                </tr>

            `;

        }).join("");


    } catch (error) {

        console.error("Admin list error:", error);

        adminTable.innerHTML = `
            <tr>
                <td colspan="3">
                    Unable to load administrator records.
                    ${escapeHTML(error.message)}
                </td>
            </tr>
        `;

    }

}


/* =========================================
   LOGOUT
========================================= */

document.getElementById("logoutBtn")
    ?.addEventListener("click", async () => {

        try {

            await signOut(auth);

            window.location.href = "login.html";

        } catch (error) {

            console.error("Logout error:", error);

            showToast("Unable to sign out.");

        }

    });


console.log("ZUNIO ADMIN MODULE INITIALIZED");
