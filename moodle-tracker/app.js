const $ = (sel) => document.querySelector(sel);

const viewLogin = $("#view-login");
const viewDashboard = $("#view-dashboard");
const loginForm = $("#login-form");
const loginBtn = $("#login-btn");
const loginError = $("#login-error");

const STORAGE_KEY = "ledger.session"; // { moodleUrl, token }
const CACHE_KEY = "ledger.cache"; // last fetched data, for instant paint / offline

function getSession() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { return null; }
}
function setSession(session) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}
function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(CACHE_KEY);
}

// ---------------- Login ----------------

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  loginBtn.disabled = true;
  loginBtn.textContent = "Signing in…";

  const moodleUrl = $("#moodleUrl").value.trim();
  const username = $("#username").value.trim();
  const password = $("#password").value;

  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moodleUrl, username, password }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Sign-in failed.");

    setSession({ moodleUrl: data.moodleUrl, token: data.token });
    $("#password").value = "";
    await enterDashboard();
  } catch (err) {
    loginError.textContent = err.message;
    loginError.hidden = false;
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = "Sign in";
  }
});

// ---------------- Dashboard ----------------

$("#logout-btn").addEventListener("click", () => {
  clearSession();
  viewDashboard.hidden = true;
  viewLogin.hidden = false;
});

$("#refresh-btn").addEventListener("click", () => loadData(true));

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = true));
    tab.classList.add("active");
    $(`#tab-${tab.dataset.tab}`).hidden = false;
  });
});

async function enterDashboard() {
  viewLogin.hidden = true;
  viewDashboard.hidden = false;

  const cached = localStorage.getItem(CACHE_KEY);
  if (cached) {
    render(JSON.parse(cached));
  } else {
    document.querySelectorAll(".tab-panel").forEach((p) => (p.innerHTML = `<div class="loading">Loading your Moodle…</div>`));
  }
  loadData(false);
}

async function loadData(isManualRefresh) {
  const session = getSession();
  if (!session) return;

  const refreshBtn = $("#refresh-btn");
  if (isManualRefresh) refreshBtn.textContent = "…";

  try {
    const r = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(session),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Could not load data.");

    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    render(data);
  } catch (err) {
    $("#sync-line").textContent = `Last sync failed: ${err.message}`;
  } finally {
    if (isManualRefresh) refreshBtn.textContent = "↻";
  }
}

// ---------------- Rendering ----------------

function render(data) {
  renderDue(data.events || []);
  renderGrades(data.courses || [], data.grades || [], data.courseTotals || {});
  renderCourses(data.courses || []);

  const synced = new Date(data.fetchedAt || Date.now());
  $("#sync-line").textContent = `Synced ${synced.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function dayKey(ts) {
  const d = new Date(ts * 1000);
  return d.toDateString();
}

function formatDayLabel(ts) {
  const d = new Date(ts * 1000);
  const today = new Date();
  const diffDays = Math.round((new Date(d.toDateString()) - new Date(today.toDateString())) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  if (diffDays < 0) return `${d.toLocaleDateString([], { month: "short", day: "numeric" })} · overdue`;
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

function renderDue(events) {
  const el = $("#tab-due");
  if (!events.length) {
    el.innerHTML = emptyState("✓", "Nothing due. Ledger's clear.");
    return;
  }

  const groups = new Map();
  for (const ev of events) {
    const key = dayKey(ev.dueTimestamp);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ev);
  }

  let html = "";
  for (const [, evs] of groups) {
    const first = evs[0];
    const overdue = first.overdue;
    html += `<div class="day-group">
      <p class="day-label ${overdue ? "overdue-label" : ""}">${formatDayLabel(first.dueTimestamp)}</p>
      ${evs.map((ev) => `
        <div class="entry ${ev.overdue ? "overdue" : ""}">
          <div class="entry-body">
            <p class="entry-name">${escapeHtml(ev.name)}</p>
            <p class="entry-course">${escapeHtml(ev.courseName)}</p>
          </div>
          <span class="entry-time">${new Date(ev.dueTimestamp * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
        </div>
      `).join("")}
    </div>`;
  }
  el.innerHTML = html;
}

function renderGrades(courses, grades, courseTotals) {
  const el = $("#tab-grades");
  const byCourse = new Map(courses.map((c) => [c.id, c]));
  const grouped = new Map();
  for (const g of grades) {
    if (!grouped.has(g.courseId)) grouped.set(g.courseId, []);
    grouped.get(g.courseId).push(g);
  }

  if (!grouped.size) {
    el.innerHTML = emptyState("—", "No grades posted yet.");
    return;
  }

  let html = "";
  for (const [courseId, items] of grouped) {
    const course = byCourse.get(courseId);
    const total = courseTotals[courseId];
    html += `<div class="course-block">
      <div class="course-block-header">
        <h3>${escapeHtml(course?.name || "Course")}</h3>
        ${total ? `<span class="grade-mark">${escapeHtml(total.percentage || total.grade)}</span>` : ""}
      </div>
      ${items.map((it) => `
        <div class="grade-row">
          <span class="item-name">${escapeHtml(it.itemName || "")}</span>
          <span class="item-grade">${escapeHtml(it.grade || "")}</span>
        </div>
      `).join("")}
    </div>`;
  }
  el.innerHTML = html;
}

function renderCourses(courses) {
  const el = $("#tab-courses");
  if (!courses.length) {
    el.innerHTML = emptyState("—", "No courses found.");
    return;
  }
  el.innerHTML = courses.map((c) => `
    <div class="course-card">
      <h3>${escapeHtml(c.name)}</h3>
      <span class="short">${escapeHtml(c.shortName || "")}</span>
    </div>
  `).join("");
}

function emptyState(mark, text) {
  return `<div class="empty-state"><span class="mark">${mark}</span><p>${text}</p></div>`;
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str ?? "";
  return d.innerHTML;
}

// ---------------- Boot ----------------

(function boot() {
  const session = getSession();
  if (session) enterDashboard();
})();

// Register service worker for installability / basic offline shell
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
