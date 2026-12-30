/* ========================================
   ZUNIO - SELF STUDY DASHBOARD
   Timer + Tasks + Notes + Schedule
   Goals + Statistics + Firebase
======================================== */

import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";

import {
    doc,
    getDoc,
    setDoc
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

/* ========================================
   ELEMENTS
======================================== */

const $ = id => document.getElementById(id);

const el = {
    studyUser: $("studyUser"),
    todayDate: $("todayDate"),

    todayStudyTime: $("todayStudyTime"),
    completedTasks: $("completedTasks"),
    studyStreak: $("studyStreak"),
    totalStudyTime: $("totalStudyTime"),

    timerDisplay: $("timerDisplay"),
    timerStatus: $("timerStatus"),
    timerStart: $("timerStart"),
    timerReset: $("timerReset"),
    timerTabs: document.querySelectorAll(".timer-tab"),

    goalProgress: $("goalProgress"),
    goalHours: $("goalHours"),
    goalProgressBar: $("goalProgressBar"),
    dailyGoal: $("dailyGoal"),
    saveGoal: $("saveGoal"),

    taskForm: $("taskForm"),
    taskInput: $("taskInput"),
    taskList: $("taskList"),
    taskCount: $("taskCount"),

    noteTitle: $("noteTitle"),
    noteContent: $("noteContent"),
    saveNote: $("saveNote"),
    notesList: $("notesList"),

    scheduleForm: $("scheduleForm"),
    scheduleSubject: $("scheduleSubject"),
    scheduleDate: $("scheduleDate"),
    scheduleTime: $("scheduleTime"),
    scheduleList: $("scheduleList"),

    totalSessions: $("totalSessions"),
    totalMinutes: $("totalMinutes"),
    totalCompleted: $("totalCompleted"),
    weeklyChart: $("weeklyChart")
};

/* ========================================
   STATE
======================================== */

const STORAGE_KEY = "zunio_self_study_guest";

let currentUser = null;
let saveTimer = null;
let timerInterval = null;
let timerSeconds = 25 * 60;
let selectedMinutes = 25;
let timerRunning = false;
let isFocusMode = true;

let studyData = {
    tasks: [],
    notes: [],
    schedules: [],
    dailyGoal: 2,
    studyByDate: {},
    totalSessions: 0,
    totalMinutes: 0,
    streak: 0
};

let escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
}[char]));

function todayKey() {
    const date = new Date();

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function formatDate(dateString) {
    if (!dateString) return "";

    return new Date(`${dateString}T00:00:00`).toLocaleDateString(
        undefined,
        {
            month: "short",
            day: "numeric",
            year: "numeric"
        }
    );
}

function getTodayMinutes() {
    return Number(studyData.studyByDate[todayKey()] || 0);
}

function formatMinutes(minutes) {
    minutes = Math.max(0, Number(minutes) || 0);

    if (minutes < 60) {
        return `${minutes}m`;
    }

    const hours = Math.floor(minutes / 60);
    const remaining = minutes % 60;

    return remaining ? `${hours}h ${remaining}m` : `${hours}h`;
}

/* ========================================
   STORAGE
======================================== */

function saveData() {
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(studyData)
    );

    if (!currentUser) return;

    clearTimeout(saveTimer);

    saveTimer = setTimeout(async () => {
        try {
            await setDoc(
                doc(db, "selfStudy", currentUser.uid),
                {
                    ...studyData,
                    updatedAt: new Date().toISOString()
                }
            );
        } catch (error) {
            console.error("Study data save error:", error);
            alert("Study data could not be saved. Please check your connection.");
        }
    }, 400);
}

function loadGuestData() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);

        if (saved) {
            studyData = {
                ...studyData,
                ...JSON.parse(saved)
            };
        }
    } catch (error) {
        console.error("Guest data error:", error);
    }

    renderAll();
}

async function loadUserData(user) {
    try {
        const snapshot = await getDoc(
            doc(db, "selfStudy", user.uid)
        );

        if (snapshot.exists()) {
            studyData = {
                ...studyData,
                ...snapshot.data()
            };
        } else {
            await setDoc(
                doc(db, "selfStudy", user.uid),
                studyData
            );
        }

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(studyData)
        );

        renderAll();

    } catch (error) {
        console.error("Study data loading error:", error);

        alert(
            "Could not load your study data. Please check Firestore settings."
        );

        loadGuestData();
    }
}

/* ========================================
   DATE
======================================== */

function initializeDate() {
    el.todayDate.textContent = new Date().toLocaleDateString(
        undefined,
        {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric"
        }
    );

    el.scheduleDate.value = todayKey();
}

/* ========================================
   TIMER
======================================== */

function updateTimerDisplay() {
    const minutes = Math.floor(timerSeconds / 60);
    const seconds = timerSeconds % 60;

    el.timerDisplay.textContent =
        `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function stopTimer() {
    clearInterval(timerInterval);

    timerInterval = null;
    timerRunning = false;

    el.timerStart.textContent = "Start Focus";
}

function selectTimer(minutes, focusMode) {
    stopTimer();

    selectedMinutes = minutes;
    timerSeconds = minutes * 60;
    isFocusMode = focusMode;

    el.timerStatus.textContent = focusMode
        ? "Ready to focus?"
        : "Time to relax!";

    el.timerTabs.forEach(tab => {
        tab.classList.toggle(
            "active",
            Number(tab.dataset.minutes) === minutes
        );
    });

    updateTimerDisplay();
}

function completeFocusSession() {
    studyData.totalSessions =
        Number(studyData.totalSessions || 0) + 1;

    studyData.totalMinutes =
        Number(studyData.totalMinutes || 0) + selectedMinutes;

    const key = todayKey();

    studyData.studyByDate[key] =
        Number(studyData.studyByDate[key] || 0) + selectedMinutes;

    saveData();
    renderAll();

    el.timerStatus.textContent = "Session completed! Great work 🎉";

    alert("Focus session completed! Take a short break.");
}

function startTimer() {
    if (timerRunning) {
        stopTimer();
        el.timerStatus.textContent = "Timer paused";
        return;
    }

    timerRunning = true;
    el.timerStart.textContent = "Pause";
    el.timerStatus.textContent = "You're doing great!";

    timerInterval = setInterval(() => {
        timerSeconds--;

        updateTimerDisplay();

        if (timerSeconds <= 0) {
            stopTimer();

            if (isFocusMode) {
                completeFocusSession();
            } else {
                el.timerStatus.textContent = "Break finished. Ready to focus?";
                alert("Break finished! Ready for another focus session?");
            }
        }
    }, 1000);
}

el.timerStart.addEventListener("click", startTimer);

el.timerReset.addEventListener("click", () => {
    selectTimer(selectedMinutes, isFocusMode);
});

el.timerTabs.forEach(tab => {
    tab.addEventListener("click", () => {
        const minutes = Number(tab.dataset.minutes);

        selectTimer(
            minutes,
            minutes === 25
        );
    });
});

/* ========================================
   TASKS
======================================== */

function renderTasks() {
    const tasks = studyData.tasks || [];

    const completed = tasks.filter(task => task.done).length;

    el.taskCount.textContent = `${tasks.length} tasks`;
    el.completedTasks.textContent = completed;
    el.totalCompleted.textContent = completed;

    if (!tasks.length) {
        el.taskList.innerHTML =
            `<p class="empty-state">No tasks yet. Add your first task!</p>`;
        return;
    }

    el.taskList.innerHTML = tasks.map(task => `
        <div class="task-item ${task.done ? "done" : ""}">
            <input
                type="checkbox"
                data-task-check="${escapeHTML(task.id)}"
                ${task.done ? "checked" : ""}
                aria-label="Complete task"
            >

            <span class="task-text">
                ${escapeHTML(task.text)}
            </span>

            <button
                class="delete-btn"
                type="button"
                data-task-delete="${escapeHTML(task.id)}"
                aria-label="Delete task"
            >×</button>
        </div>
    `).join("");
}

el.taskForm.addEventListener("submit", event => {
    event.preventDefault();

    const text = el.taskInput.value.trim();

    if (!text) return;

    studyData.tasks.unshift({
        id: crypto.randomUUID(),
        text,
        done: false,
        createdAt: new Date().toISOString()
    });

    el.taskInput.value = "";

    saveData();
    renderTasks();
});

el.taskList.addEventListener("change", event => {
    const checkbox = event.target.closest("[data-task-check]");

    if (!checkbox) return;

    const task = studyData.tasks.find(
        item => item.id === checkbox.dataset.taskCheck
    );

    if (!task) return;

    task.done = checkbox.checked;

    saveData();
    renderTasks();
});

el.taskList.addEventListener("click", event => {
    const button = event.target.closest("[data-task-delete]");

    if (!button) return;

    studyData.tasks = studyData.tasks.filter(
        task => task.id !== button.dataset.taskDelete
    );

    saveData();
    renderTasks();
});

/* ========================================
   NOTES
======================================== */

function renderNotes() {
    const notes = studyData.notes || [];

    if (!notes.length) {
        el.notesList.innerHTML =
            `<p class="empty-state">Your saved notes will appear here.</p>`;
        return;
    }

    el.notesList.innerHTML = notes.map(note => `
        <div class="note-item">
            <button
                class="delete-btn note-delete"
                type="button"
                data-note-delete="${escapeHTML(note.id)}"
                aria-label="Delete note"
            >×</button>

            <strong>${escapeHTML(note.title || "Untitled Note")}</strong>

            <p>${escapeHTML(note.content || "")}</p>
        </div>
    `).join("");
}

el.saveNote.addEventListener("click", () => {
    const title = el.noteTitle.value.trim();
    const content = el.noteContent.value.trim();

    if (!title && !content) {
        alert("Please write a note first.");
        return;
    }

    studyData.notes.unshift({
        id: crypto.randomUUID(),
        title: title || "Untitled Note",
        content,
        createdAt: new Date().toISOString()
    });

    el.noteTitle.value = "";
    el.noteContent.value = "";

    saveData();
    renderNotes();
});

el.notesList.addEventListener("click", event => {
    const button = event.target.closest("[data-note-delete]");

    if (!button) return;

    studyData.notes = studyData.notes.filter(
        note => note.id !== button.dataset.noteDelete
    );

    saveData();
    renderNotes();
});

/* ========================================
   STUDY GOALS
======================================== */

function renderGoal() {
    const goal = Math.max(
        1,
        Number(studyData.dailyGoal) || 2
    );

    const studiedMinutes = getTodayMinutes();
    const goalMinutes = goal * 60;

    const percent = Math.min(
        100,
        Math.round(studiedMinutes / goalMinutes * 100)
    );

    el.dailyGoal.value = goal;
    el.goalProgress.textContent = `${percent}%`;
    el.goalHours.textContent =
        `${(studiedMinutes / 60).toFixed(1)} / ${goal} hours`;

    el.goalProgressBar.style.width = `${percent}%`;
}

el.saveGoal.addEventListener("click", () => {
    const goal = Number(el.dailyGoal.value);

    if (!goal || goal < 1 || goal > 24) {
        alert("Please enter a goal between 1 and 24 hours.");
        return;
    }

    studyData.dailyGoal = goal;

    saveData();
    renderGoal();
});

/* ========================================
   SCHEDULE
======================================== */

function renderSchedules() {
    const schedules = [...(studyData.schedules || [])];

    schedules.sort((a, b) => {
        return `${a.date} ${a.time}`.localeCompare(
            `${b.date} ${b.time}`
        );
    });

    if (!schedules.length) {
        el.scheduleList.innerHTML =
            `<p class="empty-state">No schedule added yet.</p>`;
        return;
    }

    el.scheduleList.innerHTML = schedules.map(item => `
        <div class="schedule-item">
            <div class="schedule-info">
                <strong>${escapeHTML(item.subject)}</strong>
                <span>
                    ${escapeHTML(formatDate(item.date))}
                    · ${escapeHTML(item.time)}
                </span>
            </div>

            <button
                class="delete-btn"
                type="button"
                data-schedule-delete="${escapeHTML(item.id)}"
                aria-label="Delete schedule"
            >×</button>
        </div>
    `).join("");
}

el.scheduleForm.addEventListener("submit", event => {
    event.preventDefault();

    const subject = el.scheduleSubject.value.trim();
    const date = el.scheduleDate.value;
    const time = el.scheduleTime.value;

    if (!subject || !date || !time) return;

    studyData.schedules.push({
        id: crypto.randomUUID(),
        subject,
        date,
        time
    });

    el.scheduleSubject.value = "";
    el.scheduleDate.value = todayKey();
    el.scheduleTime.value = "";

    saveData();
    renderSchedules();
});

el.scheduleList.addEventListener("click", event => {
    const button = event.target.closest("[data-schedule-delete]");

    if (!button) return;

    studyData.schedules = studyData.schedules.filter(
        item => item.id !== button.dataset.scheduleDelete
    );

    saveData();
    renderSchedules();
});

/* ========================================
   STATISTICS
======================================== */

function calculateStreak() {
    const studyDates = Object.keys(studyData.studyByDate || {})
        .filter(date => Number(studyData.studyByDate[date]) > 0)
        .sort()
        .reverse();

    if (!studyDates.length) return 0;

    let streak = 0;
    const date = new Date();

    const today = todayKey();
    const yesterday = new Date(date);
    yesterday.setDate(yesterday.getDate() - 1);

    const yesterdayKey = [
        yesterday.getFullYear(),
        String(yesterday.getMonth() + 1).padStart(2, "0"),
        String(yesterday.getDate()).padStart(2, "0")
    ].join("-");

    if (studyDates[0] !== today && studyDates[0] !== yesterdayKey) {
        return 0;
    }

    for (let i = 0; i < studyDates.length; i++) {
        const expected = new Date(date);
        expected.setDate(date.getDate() - (
            studyDates[0] === today ? i : i + 1
        ));

        const key = [
            expected.getFullYear(),
            String(expected.getMonth() + 1).padStart(2, "0"),
            String(expected.getDate()).padStart(2, "0")
        ].join("-");

        if (studyDates.includes(key)) {
            streak++;
        } else {
            break;
        }
    }

    return streak;
}

function renderStatistics() {
    const todayMinutes = getTodayMinutes();
    const totalMinutes = Number(studyData.totalMinutes || 0);

    el.todayStudyTime.textContent = formatMinutes(todayMinutes);
    el.totalStudyTime.textContent =
        `${(totalMinutes / 60).toFixed(1)}h`;

    el.totalSessions.textContent =
        Number(studyData.totalSessions || 0);

    el.totalMinutes.textContent = totalMinutes;
    el.studyStreak.textContent = `${calculateStreak()} days`;

    const days = [];

    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);

        const key = [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0")
        ].join("-");

        days.push({
            key,
            label: date.toLocaleDateString(undefined, {
                weekday: "short"
            }),
            minutes: Number(studyData.studyByDate[key] || 0)
        });
    }

    const maxMinutes = Math.max(
        60,
        ...days.map(day => day.minutes)
    );

    el.weeklyChart.innerHTML = days.map(day => {
        const height = Math.max(
            3,
            day.minutes / maxMinutes * 95
        );

        return `
            <div class="chart-day">
                <small>${day.minutes}m</small>

                <div class="chart-bar-wrap">
                    <div
                        class="chart-bar"
                        style="height:${height}%"
                    ></div>
                </div>

                <span>${escapeHTML(day.label)}</span>
            </div>
        `;
    }).join("");
}

/* ========================================
   RENDER ALL
======================================== */

function renderAll() {
    renderTasks();
    renderNotes();
    renderGoal();
    renderSchedules();
    renderStatistics();
    updateTimerDisplay();
}

/* ========================================
   AUTHENTICATION
======================================== */

onAuthStateChanged(auth, async user => {
    currentUser = user;

    if (user) {
        el.studyUser.textContent =
            user.displayName || user.email || "My Study Space";

        await loadUserData(user);
    } else {
        el.studyUser.textContent = "Guest Study Space";
        loadGuestData();
    }
});

/* ========================================
   START
======================================== */

initializeDate();
selectTimer(25, true);