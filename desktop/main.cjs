const { app, BrowserWindow, ipcMain, shell, Menu } = require("electron");
const path = require("path");
const fs = require("fs");
const http = require("http");
const { spawn } = require("child_process");

const PROJECT_ROOT = path.resolve(__dirname, "..");
const BACKEND_DIR = path.join(PROJECT_ROOT, "backend");
const EXPORTS_DIR = path.join(BACKEND_DIR, "storage", "exports");
const BACKEND_PORT = 8095;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const DEV_FRONTEND_URL = process.env.CLIP_PULSE_DEV_URL || "";

let mainWindow = null;
let videoPreviewWindow = null;
let backendProc = null;
let spawnedByApp = false;

function checkHealth(url) {
  return new Promise((resolve) => {
    const req = http.get(`${url}/api/health`, { timeout: 1500 }, (res) => {
      resolve(res.statusCode === 200);
      res.resume();
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForBackend(maxAttempts = 40) {
  for (let i = 0; i < maxAttempts; i++) {
    if (await checkHealth(BACKEND_URL)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function ensureBackendRunning() {
  if (await checkHealth(BACKEND_URL)) {
    return true;
  }

  const venvPython = path.join(BACKEND_DIR, ".venv", "Scripts", "python.exe");
  const pythonCmd = fs.existsSync(venvPython) ? venvPython : "python";

  backendProc = spawn(
    pythonCmd,
    ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
    {
      cwd: BACKEND_DIR,
      windowsHide: true,
      stdio: "ignore",
    }
  );
  spawnedByApp = true;

  backendProc.on("exit", () => {
    backendProc = null;
    spawnedByApp = false;
  });

  return waitForBackend(45);
}

function stopBackend() {
  if (spawnedByApp && backendProc && !backendProc.killed) {
    try {
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(backendProc.pid), "/f", "/t"], { windowsHide: true });
      } else {
        backendProc.kill("SIGTERM");
      }
    } catch {
      // ignore cleanup error
    }
  }
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    title: "ClipPulse — 抖音 & 小红书视频分析与自动剪辑桌面端",
    backgroundColor: "#020617",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // Clean native application menu
  const template = [
    {
      label: "ClipPulse",
      submenu: [
        {
          label: "在 PC 浏览器中打开",
          click: () => shell.openExternal(DEV_FRONTEND_URL || BACKEND_URL),
        },
        {
          label: "打开成片导出目录",
          click: () => {
            fs.mkdirSync(EXPORTS_DIR, { recursive: true });
            shell.openPath(EXPORTS_DIR);
          },
        },
        { type: "separator" },
        { role: "reload", label: "刷新界面" },
        { role: "toggleDevTools", label: "开发者工具" },
        { type: "separator" },
        { role: "quit", label: "退出" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  const ready = await ensureBackendRunning();
  if (!ready) {
    await mainWindow.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        "<body style='background:#020617;color:#f8fafc;font-family:sans-serif;padding:40px'><h2>ClipPulse 后端启动失败</h2><p>请确认 backend/.venv 已安装依赖并可启动 uvicorn。</p></body>"
      )}`
    );
    return;
  }

  const targetUrl = DEV_FRONTEND_URL || BACKEND_URL;
  await mainWindow.loadURL(targetUrl);
}

ipcMain.handle("desktop:open-exports-folder", async () => {
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  await shell.openPath(EXPORTS_DIR);
  return { ok: true, path: EXPORTS_DIR };
});

ipcMain.handle("desktop:reveal-export-file", async (_event, filename) => {
  if (!filename) return { ok: false };
  const safeName = path.basename(String(filename));
  const fullPath = path.join(EXPORTS_DIR, safeName);
  if (fs.existsSync(fullPath)) {
    shell.showItemInFolder(fullPath);
    return { ok: true, path: fullPath };
  }
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  await shell.openPath(EXPORTS_DIR);
  return { ok: true, path: EXPORTS_DIR };
});

ipcMain.handle("desktop:open-in-browser", async () => {
  await shell.openExternal(DEV_FRONTEND_URL || BACKEND_URL);
  return { ok: true };
});

ipcMain.handle("desktop:open-video-window", async (_event, payload) => {
  const targetUrl = String(payload?.url || "").trim();
  const title = String(payload?.title || "热搜视频预览").trim();
  if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
    return { ok: false };
  }

  if (videoPreviewWindow && !videoPreviewWindow.isDestroyed()) {
    videoPreviewWindow.setTitle(`ClipPulse 视频播放 — ${title}`);
    await videoPreviewWindow.loadURL(targetUrl);
    videoPreviewWindow.focus();
    return { ok: true };
  }

  videoPreviewWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 860,
    minHeight: 600,
    title: `ClipPulse 视频播放 — ${title}`,
    backgroundColor: "#020617",
    autoHideMenuBar: true,
    webPreferences: {
      partition: "persist:clippulse-media",
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  videoPreviewWindow.on("closed", () => {
    videoPreviewWindow = null;
  });

  await videoPreviewWindow.loadURL(targetUrl);
  return { ok: true };
});

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  stopBackend();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  stopBackend();
});
