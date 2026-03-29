const activeWin = require("active-win");
const { ipcRenderer } = require("electron");
const { initChart, initPieChart, updateChart, updatePieChart } = require("./chart");

const TRACK_INTERVAL_MS = 5000;
const STORAGE_KEYS = {
  usage: "istr_usage",
  limits: "istr_limits",
  blockedApps: "istr_blocked_apps"
};

const appMap = {
  "Google Chrome": "chrome.exe",
  "Brave Browser": "brave.exe",
  Electron: "electron.exe"
};

function loadStoredObject(key) {
  try {
    const rawValue = localStorage.getItem(key);
    if (!rawValue) {
      return {};
    }

    const parsedValue = JSON.parse(rawValue);
    return parsedValue && typeof parsedValue === "object" && !Array.isArray(parsedValue)
      ? parsedValue
      : {};
  } catch (error) {
    console.error(`Failed to load ${key} from localStorage`, error);
    return {};
  }
}

function saveStoredObject(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Failed to save ${key} to localStorage`, error);
  }
}

function saveAppState() {
  saveStoredObject(STORAGE_KEYS.usage, usage);
  saveStoredObject(STORAGE_KEYS.limits, limits);
  saveStoredObject(STORAGE_KEYS.blockedApps, blockedApps);
}

let usage = loadStoredObject(STORAGE_KEYS.usage);
let limits = loadStoredObject(STORAGE_KEYS.limits);
let blockedApps = loadStoredObject(STORAGE_KEYS.blockedApps);
let blockingEnabled = true;

const ui = {
  usage: document.getElementById("usage"),
  appName: document.getElementById("appName"),
  timeLimit: document.getElementById("timeLimit"),
  status: document.getElementById("status"),
  statusCard: document.getElementById("statusCard"),
  trackedCount: document.getElementById("trackedCount"),
  limitCount: document.getElementById("limitCount"),
  blockingState: document.getElementById("blockingState"),
  totalUsage: document.getElementById("totalUsage"),
  topApp: document.getElementById("topApp"),
  topUsage: document.getElementById("topUsage"),
  reportScreenTime: document.getElementById("reportScreenTime"),
  reportMostUsedApp: document.getElementById("reportMostUsedApp"),
  reportAppsUsed: document.getElementById("reportAppsUsed"),
  reportLastUpdated: document.getElementById("reportLastUpdated"),
  refreshState: document.getElementById("refreshState"),
  setLimitBtn: document.getElementById("setLimitBtn"),
  stopBlockingBtn: document.getElementById("stopBlockingBtn"),
  resetBtn: document.getElementById("resetBtn"),
  appSuggestions: document.getElementById("appSuggestions")
};

function formatMinutes(seconds) {
  return `${(seconds / 60).toFixed(1)} min`;
}

function formatDuration(seconds) {
  const totalMinutes = Math.round(Number(seconds || 0) / 60);

  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (minutes === 0) {
    return `${hours} hr`;
  }

  return `${hours} hr ${minutes} min`;
}

function setStatus(message, tone = "neutral") {
  ui.status.textContent = message;
  ui.statusCard.className = `status-card status-${tone}`;
}

function getUsageEntries() {
  return Object.entries(usage).sort((a, b) => b[1] - a[1]);
}

function getProgress(app, seconds) {
  const limit = limits[app];

  if (!limit) {
    return {
      percentage: Math.min((seconds / 3600) * 100, 100),
      label: "No limit configured",
      tone: "normal"
    };
  }

  const percentage = Math.min((seconds / limit) * 100, 100);
  let tone = "normal";

  if (percentage >= 100) {
    tone = "danger";
  } else if (percentage >= 75) {
    tone = "warning";
  }

  return {
    percentage,
    label: `${formatMinutes(seconds)} / ${formatMinutes(limit)}`,
    tone
  };
}

function updateSummary() {
  const entries = getUsageEntries();
  const totalSeconds = entries.reduce((sum, [, seconds]) => sum + seconds, 0);

  ui.trackedCount.textContent = String(entries.length);
  ui.limitCount.textContent = String(Object.keys(limits).length);
  ui.blockingState.textContent = blockingEnabled ? "On" : "Paused";
  ui.totalUsage.textContent = formatMinutes(totalSeconds);

  if (entries.length === 0) {
    ui.topApp.textContent = "No activity yet";
    ui.topUsage.textContent = "0 min";
    return;
  }

  ui.topApp.textContent = entries[0][0];
  ui.topUsage.textContent = formatMinutes(entries[0][1]);
}

function generateDailyReport() {
  const entries = getUsageEntries();
  const totalSeconds = entries.reduce((sum, [, seconds]) => sum + seconds, 0);
  const mostUsedEntry = entries[0] || null;

  return {
    totalScreenTime: formatDuration(totalSeconds),
    mostUsedApp: mostUsedEntry ? mostUsedEntry[0] : "No activity yet",
    totalAppsUsed: entries.length,
    updatedAt: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    })
  };
}

function updateDailyReport() {
  const report = generateDailyReport();

  ui.reportScreenTime.textContent = report.totalScreenTime;
  ui.reportMostUsedApp.textContent = report.mostUsedApp;
  ui.reportAppsUsed.textContent = String(report.totalAppsUsed);
  ui.reportLastUpdated.textContent = `Updated at ${report.updatedAt}`;
  ui.refreshState.textContent = `Live refresh ${report.updatedAt}`;
}

function createUsageMarkup() {
  const entries = getUsageEntries();

  if (entries.length === 0) {
    return `
      <div class="usage-empty">
        <h3>No app activity yet</h3>
        <p>Keep this window open and ISTR will start tracking the app you're actively using.</p>
      </div>
    `;
  }

  return entries
    .map(([app, seconds]) => {
      const limit = limits[app];
      const progress = getProgress(app, seconds);
      const limitText = limit ? `Limit: ${formatMinutes(limit)}` : "Limit: Not set";
      const stateText =
        progress.tone === "danger"
          ? "Limit reached"
          : progress.tone === "warning"
            ? "Approaching limit"
            : "Within range";

      return `
        <article class="usage-card">
          <div class="usage-card-header">
            <div>
              <h3>${app}</h3>
              <p class="usage-meta">${limitText}</p>
            </div>
            <span class="usage-pill pill-${progress.tone}">${stateText}</span>
          </div>

          <div class="progress-track">
            <div class="progress-bar" style="width: ${progress.percentage}%"></div>
          </div>

          <div class="usage-footer">
            <span>${progress.label}</span>
            <span>${blockedApps[app] ? "Auto-closed once" : "Monitoring"}</span>
          </div>
        </article>
      `;
    })
    .join("");
}

function updateUI() {
  updateSummary();
  updateDailyReport();
  ui.usage.innerHTML = createUsageMarkup();
  updateChart(usage);
  updatePieChart(usage);
}

function setLimit() {
  const app = ui.appName.value.trim();
  const limitMinutes = Number(ui.timeLimit.value);

  if (!app || !limitMinutes) {
    setStatus("Enter both an app name and a valid time limit in minutes.", "warning");
    return;
  }

  limits[app] = limitMinutes * 60;
  blockedApps[app] = false;
  saveAppState();

  setStatus(`Limit saved for ${app} at ${limitMinutes} minutes.`, "success");
  ui.appName.value = app;
  ui.timeLimit.value = "";
  updateUI();
}

function checkLimit(app) {
  if (!blockingEnabled || !limits[app] || usage[app] <= limits[app] || blockedApps[app]) {
    return;
  }

  blockedApps[app] = true;
  saveAppState();
  setStatus(`${app} crossed its limit and was marked for blocking.`, "danger");

  const exeName = appMap[app];
  if (exeName) {
    ipcRenderer.send("close-app", {
      exeName,
      appName: app
    });
  }

  updateUI();
}

function stopBlocking() {
  blockingEnabled = false;
  setStatus("Blocking paused. Usage tracking will continue without auto-closing apps.", "warning");
  updateUI();
}

function resetData() {
  usage = {};
  limits = {};
  blockedApps = {};
  blockingEnabled = true;

  localStorage.removeItem(STORAGE_KEYS.usage);
  localStorage.removeItem(STORAGE_KEYS.limits);
  localStorage.removeItem(STORAGE_KEYS.blockedApps);

  ui.appName.value = "";
  ui.timeLimit.value = "";

  setStatus("All tracked usage and limits were reset.", "success");
  updateUI();
}

async function trackActiveWindow() {
  try {
    const window = await activeWin();

    if (!window || !window.owner || !window.owner.name) {
      return;
    }

    const app = window.owner.name;
    usage[app] = (usage[app] || 0) + TRACK_INTERVAL_MS / 1000;

    checkLimit(app);
    saveAppState();
    updateUI();
  } catch (error) {
    setStatus("Unable to read the active app window right now.", "warning");
    console.error(error);
  }
}

ui.setLimitBtn.addEventListener("click", setLimit);
ui.stopBlockingBtn.addEventListener("click", stopBlocking);
ui.resetBtn.addEventListener("click", resetData);

ui.timeLimit.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    setLimit();
  }
});

ui.appName.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    setLimit();
  }
});

ui.appSuggestions.addEventListener("click", (event) => {
  const chip = event.target.closest(".chip");
  if (!chip) {
    return;
  }

  ui.appName.value = chip.dataset.app;
  ui.appName.focus();
  setStatus(`Preset selected for ${chip.dataset.app}. Add a limit to save it.`, "neutral");
});

setInterval(trackActiveWindow, TRACK_INTERVAL_MS);
initChart();
initPieChart();
updateUI();
