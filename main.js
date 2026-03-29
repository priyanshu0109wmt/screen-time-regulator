const { app, BrowserWindow, ipcMain, Notification, nativeImage } = require("electron");
const { exec } = require("child_process");
const fs = require("fs");
const path = require("path");

let mainWindow = null;
const APP_CLOSE_DELAY_MS = 2500;

function getNotificationIcon() {
  const iconPath = path.join(__dirname, "assets", "icon.png");

  if (!fs.existsSync(iconPath)) {
    return undefined;
  }

  const icon = nativeImage.createFromPath(iconPath);
  return icon.isEmpty() ? undefined : icon;
}

function showNotification(title, message) {
  if (!Notification.isSupported()) {
    console.warn("Native notifications are not supported on this system.");
    return;
  }

  const notification = new Notification({
    title,
    body: message,
    icon: getNotificationIcon(),
    silent: false
  });

  notification.show();
}

function closeApp(exeName) {
  exec(`taskkill /IM ${exeName} /F`, (err) => {
    if (err) {
      console.log("Error:", err);
    } else {
      console.log(`${exeName} closed`);
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.loadFile("index.html");
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

ipcMain.on("close-app", (event, payload) => {
  if (!payload || typeof payload !== "object") {
    return;
  }

  const exeName = typeof payload.exeName === "string" ? payload.exeName.trim() : "";
  const appName = typeof payload.appName === "string" ? payload.appName.trim() : "";

  if (!exeName || !appName) {
    return;
  }

  const title = "Limit Exceeded";
  const message = `You have exceeded usage for ${appName}`;

  console.log(`Notification triggered for ${appName}`);
  showNotification(title, message);

  setTimeout(() => {
    console.log(`Closing ${appName} (${exeName}) after ${APP_CLOSE_DELAY_MS}ms delay`);
    closeApp(exeName);
  }, APP_CLOSE_DELAY_MS);
});
