
/* =====================================================
   ZUNIO SETTINGS
   Account
   Appearance
   Language
   Notifications
   Privacy Policy
   Terms & Conditions
   Change Password
   Admin Dashboard
===================================================== */

import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    EmailAuthProvider,
    reauthenticateWithCredential,
    updatePassword,
    sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";

import {
    doc,
    getDoc,
    setDoc
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";


/* =====================================================
   GLOBAL VARIABLES
===================================================== */

let currentUser = null;

const THEME_KEY = "zunio_theme";
const LANGUAGE_KEY = "zunio_language";
const NOTIFICATION_KEY = "zunio_notifications";

const DEFAULT_NOTIFICATION_SETTINGS = {
    likeNotifications: true,
    commentNotifications: true,
    followNotifications: true
};

let notificationSettings = {
    ...DEFAULT_NOTIFICATION_SETTINGS
};


/* =====================================================
   LANGUAGE TRANSLATIONS
===================================================== */

const translations = {

    en: {
        backHome: "Back to Home",
        settings: "Settings",
        settingsDesc: "Manage your account and website preferences.",
        account: "Account",
        accountSettings: "Account Settings",
        accountDesc: "Your account information.",
        editProfile: "Edit Profile",
        editProfileDesc: "Update your profile information.",
        open: "Open",
        manage: "Manage",
        changePassword: "Change Password",
        changePasswordDesc: "Manage your account password.",

        appearance: "Appearance",
        appearanceDesc: "Customize how ZUNIO looks.",
        theme: "Theme",
        themeDesc: "Choose your preferred website theme.",
        light: "Light",
        dark: "Dark",
        system: "System",
        language: "Language",
        languageDesc: "Select your preferred language.",

        notifications: "Notifications",
        notificationsDesc: "Control your notifications.",
        likeNotifications: "Like Notifications",
        likeDesc: "When someone likes your post.",
        commentNotifications: "Comment Notifications",
        commentDesc: "When someone comments on your post.",
        followNotifications: "Follow Notifications",
        followDesc: "When someone follows you.",

        privacy: "Privacy & Security",
        privacyDesc: "Manage your privacy and security.",
        privacyPolicy: "Privacy Policy",
        privacyPolicyDesc: "Read how your information is handled.",
        view: "View",

        about: "About ZUNIO",
        aboutDesc: "Information and support.",
        terms: "Terms & Conditions",
        termsDesc: "Read our terms and conditions.",
        helpSupport: "Help & Support",
        helpDesc: "Get help with ZUNIO.",

        adminDashboard: "Admin Dashboard",
        adminDesc: "Manage the ZUNIO website.",
        openAdmin: "Open Admin Dashboard",

        passwordPanelDesc: "Update your account password securely.",
        accountEmailLabel: "Account Email",
        currentPassword: "Current Password",
        newPassword: "New Password",
        confirmPassword: "Confirm New Password",
        forgotPassword: "Forgot your current password?",
        sendResetEmail: "Send password reset email",
        lastUpdated: "Last updated: December 30, 2026",

        guest: "Guest User",
        notSignedIn: "Not signed in",
        noAccountId: "Account ID unavailable",

        passwordRequired: "Please fill in all password fields.",
        passwordTooShort: "New password must be at least 6 characters.",
        passwordMismatch: "Passwords do not match.",
        samePassword: "Please choose a different password.",
        passwordChanged: "Password changed successfully.",
        wrongPassword: "Current password is incorrect.",
        weakPassword: "New password is too weak.",
        recentLogin: "Please sign in again before changing your password.",
        tooManyRequests: "Too many attempts. Please try again later.",
        passwordFailed: "Unable to change password.",
        signInFirst: "Please sign in first.",
        resetSent: "Password reset email sent. Please check your inbox.",
        resetFailed: "Unable to send password reset email.",
        passwordProviderRequired: "This account does not use an email password. Use your sign-in provider to manage access.",

        notificationSaved: "Notification preferences saved.",
        notificationSaveFailed: "Could not save notification preferences.",
        notSignedInToSave: "Sign in to save your notification preferences."
    },

    my: {
        backHome: "ပင်မစာမျက်နှာသို့",
        settings: "ဆက်တင်များ",
        settingsDesc: "သင့်အကောင့်နှင့် Website ဆက်တင်များကို စီမံပါ။",
        account: "အကောင့်",
        accountSettings: "အကောင့်ဆက်တင်များ",
        accountDesc: "သင့်အကောင့်အချက်အလက်များ။",
        editProfile: "Profile ပြင်ဆင်ရန်",
        editProfileDesc: "သင့် Profile အချက်အလက်များကို ပြင်ဆင်ပါ။",
        open: "ဖွင့်ရန်",
        manage: "စီမံရန်",
        changePassword: "Password ပြောင်းရန်",
        changePasswordDesc: "သင့်အကောင့် Password ကို စီမံပါ။",

        appearance: "အသွင်အပြင်",
        appearanceDesc: "ZUNIO ရဲ့ အသွင်အပြင်ကို ပြင်ဆင်ပါ။",
        theme: "Theme",
        themeDesc: "ကြိုက်နှစ်သက်ရာ Theme ကို ရွေးချယ်ပါ။",
        light: "အလင်း",
        dark: "အမှောင်",
        system: "System",
        language: "ဘာသာစကား",
        languageDesc: "ကြိုက်နှစ်သက်ရာ ဘာသာစကားကို ရွေးပါ။",

        notifications: "အသိပေးချက်များ",
        notificationsDesc: "အသိပေးချက်များကို စီမံပါ။",
        likeNotifications: "Like အသိပေးချက်",
        likeDesc: "တစ်ယောက်ယောက်က သင့် Post ကို Like ပေးသည့်အခါ။",
        commentNotifications: "Comment အသိပေးချက်",
        commentDesc: "တစ်ယောက်ယောက်က သင့် Post မှာ Comment ရေးသည့်အခါ။",
        followNotifications: "Follow အသိပေးချက်",
        followDesc: "တစ်ယောက်ယောက်က သင့်ကို Follow လုပ်သည့်အခါ။",

        privacy: "ကိုယ်ရေးလုံခြုံမှုနှင့် လုံခြုံရေး",
        privacyDesc: "သင့်ကိုယ်ရေးလုံခြုံမှုနှင့် လုံခြုံရေးကို စီမံပါ။",
        privacyPolicy: "ကိုယ်ရေးလုံခြုံမှု မူဝါဒ",
        privacyPolicyDesc: "သင့်အချက်အလက်များကို မည်သို့အသုံးပြုသည်ကို ဖတ်ရှုပါ။",
        view: "ကြည့်ရန်",

        about: "ZUNIO အကြောင်း",
        aboutDesc: "အချက်အလက်နှင့် အကူအညီ။",
        terms: "စည်းမျဉ်းနှင့် သတ်မှတ်ချက်များ",
        termsDesc: "ကျွန်ုပ်တို့၏ စည်းမျဉ်းများကို ဖတ်ရှုပါ။",
        helpSupport: "အကူအညီနှင့် ပံ့ပိုးမှု",
        helpDesc: "ZUNIO အတွက် အကူအညီရယူပါ။",

        adminDashboard: "Admin Dashboard",
        adminDesc: "ZUNIO Website ကို စီမံခန့်ခွဲပါ။",
        openAdmin: "Admin Dashboard ဖွင့်ရန်",

        passwordPanelDesc: "သင့်အကောင့် Password ကို လုံခြုံစွာ ပြောင်းလဲပါ။",
        accountEmailLabel: "အကောင့် Email",
        currentPassword: "လက်ရှိ Password",
        newPassword: "Password အသစ်",
        confirmPassword: "Password အသစ် ထပ်မံရိုက်ထည့်ပါ",
        forgotPassword: "လက်ရှိ Password မေ့သွားပါသလား။",
        sendResetEmail: "Password ပြန်လည်သတ်မှတ်ရန် Email ပို့မည်",
        lastUpdated: "နောက်ဆုံးပြင်ဆင်သည့်ရက် - ဒီဇင်ဘာ ၃၀၊ ၂၀၂၆",

        guest: "ဧည့်သည်",
        notSignedIn: "အကောင့်ဝင်မထားပါ",
        noAccountId: "Account ID မရှိပါ",

        passwordRequired: "Password အကွက်အားလုံး ဖြည့်ပေးပါ။",
        passwordTooShort: "Password အသစ်သည် အနည်းဆုံး ၆ လုံး ရှိရပါမည်။",
        passwordMismatch: "Password နှစ်ခု မတူညီပါ။",
        samePassword: "လက်ရှိ Password နှင့် မတူသော Password ကို ရွေးပါ။",
        passwordChanged: "Password အောင်မြင်စွာ ပြောင်းလဲပြီးပါပြီ။",
        wrongPassword: "လက်ရှိ Password မှားယွင်းနေပါသည်။",
        weakPassword: "Password အသစ်သည် အားနည်းနေပါသည်။",
        recentLogin: "Password ပြောင်းရန် အကောင့်ကို ပြန်ဝင်ပေးပါ။",
        tooManyRequests: "ကြိုးစားမှုများလွန်းနေပါသည်။ နောက်မှ ပြန်ကြိုးစားပါ။",
        passwordFailed: "Password ပြောင်းလဲ၍ မရပါ။",
        signInFirst: "အရင်ဆုံး အကောင့်ဝင်ပေးပါ။",
        resetSent: "Password Reset Email ပို့ပြီးပါပြီ။ Inbox ကို စစ်ဆေးပါ။",
        resetFailed: "Password Reset Email ပို့၍ မရပါ။",
        passwordProviderRequired: "ဤအကောင့်သည် Email Password အသုံးမပြုပါ။ မူလ Sign-in နည်းလမ်းကို အသုံးပြုပါ။",

        notificationSaved: "အသိပေးချက်ဆက်တင်များ သိမ်းဆည်းပြီးပါပြီ။",
        notificationSaveFailed: "အသိပေးချက်ဆက်တင်များ သိမ်းဆည်း၍ မရပါ။",
        notSignedInToSave: "အသိပေးချက်ဆက်တင်များ သိမ်းရန် အကောင့်ဝင်ပါ။"
    }

};


/* =====================================================
   LANGUAGE FUNCTIONS
===================================================== */

function getLanguage() {

    const saved = localStorage.getItem(LANGUAGE_KEY);

    return saved || "en";

}


function translate(key) {

    const language = getLanguage();

    return translations[language]?.[key]
        || translations.en[key]
        || key;

}


function applyLanguage() {

    const language = getLanguage();

    document.documentElement.lang = language;

    document.documentElement.dir =
        language === "ar" ? "rtl" : "ltr";

    document.querySelectorAll("[data-i18n]").forEach(element => {

        const key = element.dataset.i18n;

        if (key) {
            element.textContent = translate(key);
        }

    });

    const languageSelect = document.getElementById("languageSelect");

    if (languageSelect) {
        languageSelect.value = language;
    }

}


function setupLanguage() {

    const languageSelect = document.getElementById("languageSelect");

    if (!languageSelect) return;

    languageSelect.addEventListener("change", () => {

        const language = languageSelect.value;

        localStorage.setItem(LANGUAGE_KEY, language);

        applyLanguage();

    });

    applyLanguage();

}


/* =====================================================
   THEME FUNCTIONS
===================================================== */

function getSystemTheme() {

    return window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";

}


function getSavedTheme() {

    return localStorage.getItem(THEME_KEY) || "system";

}


function applyTheme() {

    const savedTheme = getSavedTheme();

    const actualTheme =
        savedTheme === "system"
            ? getSystemTheme()
            : savedTheme;

    document.documentElement.dataset.theme = actualTheme;

    document.documentElement.style.colorScheme = actualTheme;

    document.querySelectorAll("[data-theme-choice]").forEach(button => {

        const selected =
            button.dataset.themeChoice === savedTheme;

        button.classList.toggle("active", selected);

        button.setAttribute(
            "aria-pressed",
            String(selected)
        );

    });

}


function setupTheme() {

    document.querySelectorAll("[data-theme-choice]").forEach(button => {

        button.addEventListener("click", () => {

            const theme = button.dataset.themeChoice;

            if (!["light", "dark", "system"].includes(theme)) {
                return;
            }

            localStorage.setItem(THEME_KEY, theme);

            applyTheme();

        });

    });

    applyTheme();

    if (window.matchMedia) {

        const mediaQuery = window.matchMedia(
            "(prefers-color-scheme: dark)"
        );

        if (mediaQuery.addEventListener) {

            mediaQuery.addEventListener("change", () => {

                if (getSavedTheme() === "system") {
                    applyTheme();
                }

            });

        }

    }

}


/* =====================================================
   MESSAGE HELPER
===================================================== */

function showMessage(elementId, message, type = "success") {

    const element = document.getElementById(elementId);

    if (!element) return;

    element.textContent = message;

    element.classList.remove("success", "error");

    element.classList.add(type);

}


function clearMessage(elementId) {

    const element = document.getElementById(elementId);

    if (!element) return;

    element.textContent = "";

    element.classList.remove("success", "error");

}


/* =====================================================
   ACCOUNT INFORMATION
===================================================== */

async function loadAccountInformation(user) {

    const accountName = document.getElementById("accountName");
    const accountEmail = document.getElementById("accountEmail");
    const accountAvatar = document.getElementById("accountAvatar");
    const accountId = document.getElementById("accountId");
    const passwordUserEmail = document.getElementById("passwordUserEmail");

    if (!user) {

        if (accountName) {
            accountName.textContent = translate("guest");
        }

        if (accountEmail) {
            accountEmail.textContent = translate("notSignedIn");
        }

        if (accountId) {
            accountId.textContent = translate("noAccountId");
        }

        if (passwordUserEmail) {
            passwordUserEmail.textContent = translate("notSignedIn");
        }

        if (accountAvatar) {
            accountAvatar.textContent = "U";
            accountAvatar.style.backgroundImage = "none";
        }

        return;

    }

    if (accountEmail) {
        accountEmail.textContent = user.email || "";
    }

    if (passwordUserEmail) {
        passwordUserEmail.textContent = user.email || "";
    }

    try {

        const profileRef = doc(db, "userProfiles", user.uid);

        const profileSnap = await getDoc(profileRef);

        const profile = profileSnap.exists()
            ? profileSnap.data()
            : {};

        const displayName =
            profile.displayName ||
            user.displayName ||
            "ZUNIO User";

        if (accountName) {
            accountName.textContent = displayName;
        }

        if (accountId) {
            accountId.textContent =
                profile.accountId || translate("noAccountId");
        }

        if (accountAvatar) {

            const avatarUrl =
                profile.avatarUrl || user.photoURL || "";

            if (avatarUrl) {

                accountAvatar.textContent = "";

                accountAvatar.style.backgroundImage =
                    `url("${avatarUrl}")`;

                accountAvatar.style.backgroundSize = "cover";
                accountAvatar.style.backgroundPosition = "center";

            } else {

                accountAvatar.style.backgroundImage = "none";

                accountAvatar.textContent =
                    displayName.charAt(0).toUpperCase();

            }

        }

    } catch (error) {

        console.error("Account information error:", error);

        if (accountName) {
            accountName.textContent =
                user.displayName || "ZUNIO User";
        }

    }

}


/* =====================================================
   ADMIN DASHBOARD ACCESS
===================================================== */

async function checkAdminAccess(user) {

    const adminSection = document.getElementById("adminSection");

    const adminSideLink = document.getElementById("adminSideLink");

    if (adminSection) {
        adminSection.hidden = true;
    }

    if (adminSideLink) {
        adminSideLink.hidden = true;
    }

    if (!user) return;

    try {

        const adminRef = doc(db, "admins", user.uid);

        const adminSnap = await getDoc(adminRef);

        if (!adminSnap.exists()) return;

        const adminData = adminSnap.data();

        const allowed =
            adminData.active === true &&
            ["admin", "superadmin"].includes(adminData.role);

        if (adminSection) {
            adminSection.hidden = !allowed;
        }

        if (adminSideLink) {
            adminSideLink.hidden = !allowed;
        }

    } catch (error) {

        console.error("Admin access check error:", error);

    }

}


/* =====================================================
   NOTIFICATION SETTINGS
   Firestore:
   userProfiles/{uid}.notificationSettings
===================================================== */

function loadLocalNotificationSettings() {

    try {

        const saved = JSON.parse(
            localStorage.getItem(NOTIFICATION_KEY) || "{}"
        );

        notificationSettings = {
            ...DEFAULT_NOTIFICATION_SETTINGS,
            ...saved
        };

    } catch (error) {

        notificationSettings = {
            ...DEFAULT_NOTIFICATION_SETTINGS
        };

    }

}


function renderNotificationSettings() {

    document.querySelectorAll("[data-setting]").forEach(input => {

        const key = input.dataset.setting;

        if (
            Object.prototype.hasOwnProperty.call(
                DEFAULT_NOTIFICATION_SETTINGS,
                key
            )
        ) {

            input.checked = notificationSettings[key];

        }

    });

}


async function loadNotificationSettings(user) {

    if (!user) {

        loadLocalNotificationSettings();

        renderNotificationSettings();

        return;

    }

    try {

        const profileRef = doc(db, "userProfiles", user.uid);

        const profileSnap = await getDoc(profileRef);

        const savedSettings = profileSnap.exists()
            ? profileSnap.data().notificationSettings || {}
            : {};

        notificationSettings = {
            ...DEFAULT_NOTIFICATION_SETTINGS,
            ...savedSettings
        };

        localStorage.setItem(
            NOTIFICATION_KEY,
            JSON.stringify(notificationSettings)
        );

        renderNotificationSettings();

    } catch (error) {

        console.error("Notification settings load error:", error);

        loadLocalNotificationSettings();

        renderNotificationSettings();

    }

}


async function saveNotificationSettings() {

    const settings = {};

    document.querySelectorAll("[data-setting]").forEach(input => {

        const key = input.dataset.setting;

        if (
            Object.prototype.hasOwnProperty.call(
                DEFAULT_NOTIFICATION_SETTINGS,
                key
            )
        ) {

            settings[key] = input.checked;

        }

    });

    notificationSettings = {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        ...settings
    };

    localStorage.setItem(
        NOTIFICATION_KEY,
        JSON.stringify(notificationSettings)
    );

    if (!currentUser) {

        showMessage(
            "notificationMessage",
            translate("notSignedInToSave"),
            "error"
        );

        return;

    }

    try {

        await setDoc(
            doc(db, "userProfiles", currentUser.uid),
            {
                notificationSettings: notificationSettings
            },
            {
                merge: true
            }
        );

        showMessage(
            "notificationMessage",
            translate("notificationSaved"),
            "success"
        );

    } catch (error) {

        console.error("Notification settings save error:", error);

        showMessage(
            "notificationMessage",
            translate("notificationSaveFailed"),
            "error"
        );

    }

}


function setupNotifications() {

    loadLocalNotificationSettings();

    renderNotificationSettings();

    document.querySelectorAll("[data-setting]").forEach(input => {

        input.addEventListener("change", saveNotificationSettings);

    });

}


/* =====================================================
   CHANGE PASSWORD
===================================================== */

function setupChangePassword() {

    const passwordForm = document.getElementById("passwordForm");

    const resetPasswordBtn = document.getElementById("resetPasswordBtn");

    if (passwordForm) {

        passwordForm.addEventListener("submit", async event => {

            event.preventDefault();

            clearMessage("passwordMessage");

            if (!currentUser) {

                showMessage(
                    "passwordMessage",
                    translate("signInFirst"),
                    "error"
                );

                return;

            }

            const currentPassword =
                document.getElementById("currentPassword")?.value || "";

            const newPassword =
                document.getElementById("newPassword")?.value || "";

            const confirmPassword =
                document.getElementById("confirmPassword")?.value || "";

            if (
                !currentPassword ||
                !newPassword ||
                !confirmPassword
            ) {

                showMessage(
                    "passwordMessage",
                    translate("passwordRequired"),
                    "error"
                );

                return;

            }

            if (newPassword.length < 6) {

                showMessage(
                    "passwordMessage",
                    translate("passwordTooShort"),
                    "error"
                );

                return;

            }

            if (newPassword !== confirmPassword) {

                showMessage(
                    "passwordMessage",
                    translate("passwordMismatch"),
                    "error"
                );

                return;

            }

            if (currentPassword === newPassword) {

                showMessage(
                    "passwordMessage",
                    translate("samePassword"),
                    "error"
                );

                return;

            }

            const hasPasswordProvider =
                currentUser.providerData?.some(
                    provider => provider.providerId === "password"
                );

            if (!hasPasswordProvider || !currentUser.email) {

                showMessage(
                    "passwordMessage",
                    translate("passwordProviderRequired"),
                    "error"
                );

                return;

            }

            const button = document.getElementById("changePasswordBtn");

            try {

                if (button) {
                    button.disabled = true;
                    button.textContent = "Updating...";
                }

                const credential = EmailAuthProvider.credential(
                    currentUser.email,
                    currentPassword
                );

                await reauthenticateWithCredential(
                    currentUser,
                    credential
                );

                await updatePassword(
                    currentUser,
                    newPassword
                );

                passwordForm.reset();

                showMessage(
                    "passwordMessage",
                    translate("passwordChanged"),
                    "success"
                );

            } catch (error) {

                console.error("Change password error:", error);

                let message = translate("passwordFailed");

                if (
                    error.code === "auth/wrong-password" ||
                    error.code === "auth/invalid-credential"
                ) {

                    message = translate("wrongPassword");

                } else if (error.code === "auth/weak-password") {

                    message = translate("weakPassword");

                } else if (
                    error.code === "auth/requires-recent-login"
                ) {

                    message = translate("recentLogin");

                } else if (
                    error.code === "auth/too-many-requests"
                ) {

                    message = translate("tooManyRequests");

                }

                showMessage(
                    "passwordMessage",
                    message,
                    "error"
                );

            } finally {

                if (button) {

                    button.disabled = false;

                    button.textContent = translate("changePassword");

                }

            }

        });

    }


    if (resetPasswordBtn) {

        resetPasswordBtn.addEventListener("click", async () => {

            clearMessage("passwordMessage");

            if (!currentUser || !currentUser.email) {

                showMessage(
                    "passwordMessage",
                    translate("signInFirst"),
                    "error"
                );

                return;

            }

            try {

                await sendPasswordResetEmail(
                    auth,
                    currentUser.email
                );

                showMessage(
                    "passwordMessage",
                    translate("resetSent"),
                    "success"
                );

            } catch (error) {

                console.error("Password reset error:", error);

                showMessage(
                    "passwordMessage",
                    translate("resetFailed"),
                    "error"
                );

            }

        });

    }

}


/* =====================================================
   IN-PAGE PANELS
===================================================== */

function closePanels() {

    document.querySelectorAll(
        "#passwordPanel, #privacyPanel, #termsPanel"
    ).forEach(panel => {

        panel.hidden = true;

        panel.classList.remove("active");

    });

}


function openPanel(panelId) {

    const panel = document.getElementById(panelId);

    if (!panel) return;

    closePanels();

    panel.hidden = false;

    panel.classList.add("active");

    panel.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

}


function setupPanels() {

    document.querySelectorAll("[data-open-panel]").forEach(button => {

        button.addEventListener("click", () => {

            openPanel(button.dataset.openPanel);

        });

    });


    document.querySelectorAll("[data-close-panel]").forEach(button => {

        button.addEventListener("click", closePanels);

    });

}


/* =====================================================
   SIDEBAR NAVIGATION
===================================================== */

function setupSidebar() {

    document.querySelectorAll(
        ".settings-sidebar .side-link"
    ).forEach(link => {

        link.addEventListener("click", event => {

            const targetId = link.getAttribute("href");

            if (!targetId || !targetId.startsWith("#")) return;

            const target = document.querySelector(targetId);

            if (!target || target.hidden) return;

            event.preventDefault();

            closePanels();

            target.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

            document.querySelectorAll(
                ".settings-sidebar .side-link"
            ).forEach(item => {

                item.classList.remove("active");

            });

            link.classList.add("active");

        });

    });

}


/* =====================================================
   AUTH STATE
===================================================== */

onAuthStateChanged(auth, async user => {

    currentUser = user;

    await loadAccountInformation(user);

    await loadNotificationSettings(user);

    await checkAdminAccess(user);

});


/* =====================================================
   INITIALIZE
===================================================== */

function initializeSettings() {

    setupTheme();

    setupLanguage();

    setupNotifications();

    setupChangePassword();

    setupPanels();

    setupSidebar();

    console.log("ZUNIO SETTINGS INITIALIZED");

}


if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        initializeSettings,
        { once: true }
    );

} else {

    initializeSettings();

}
