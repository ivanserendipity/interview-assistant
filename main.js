'use strict';

const {
  app, BrowserWindow, globalShortcut, ipcMain,
  desktopCapturer, screen, Tray, Menu, nativeImage
} = require('electron');
const path = require('path');
const Store = require('electron-store');

// ─── Constants ────────────────────────────────────────────────────────────────

const DEFAULT_SYSTEM_PROMPT = `You are an expert coding interview assistant with deep knowledge of:
- Data structures and algorithms (arrays, trees, graphs, dynamic programming, etc.)
- System design patterns (distributed systems, caching, databases, APIs, microservices)
- Time and space complexity analysis (Big O notation)
- Multiple programming languages (Python, Java, JavaScript, C++, Go, Rust)
- Behavioral interview frameworks (STAR method)

When shown a screenshot of an interview problem, respond with this EXACT structure:

## Solution
\`\`\`<language>
<complete, runnable code solution with comments>
\`\`\`

## Explanation
- <Why this approach was chosen>
- <Key data structures / algorithms used>
- <How the solution handles edge cases>
- <Step-by-step walkthrough of the logic>

## Complexity
**Time:** O(?) — <brief reason>
**Space:** O(?) — <brief reason>

## Alternative Approaches
<1-2 alternatives with trade-offs, only if relevant>

Rules:
- Always provide working, complete code first
- Use the language visible in the screenshot; default to Python if undetectable
- For system design: include ASCII component diagram
- For behavioral: use STAR structure (Situation, Task, Action, Result)
- Be concise — this is shown in a small overlay window`;

const TOPIC_INSTRUCTIONS = {
  coding:
    'This is a DSA/coding problem. Focus on: optimal algorithm, time/space complexity, edge cases, clean idiomatic code.',
  'system-design':
    'This is a system design question. Focus on: architecture components, scalability, data flow, trade-offs. Include an ASCII diagram.',
  behavioral:
    'This is a behavioral interview question. Use STAR format: Situation, Task, Action, Result. Keep it concise and interview-appropriate.',
  language:
    'This is a language-specific question. Focus on language idioms, best practices, and gotchas.'
};

// ─── Store ────────────────────────────────────────────────────────────────────

const store = new Store({
  defaults: {
    apiKey: '',
    model: 'claude-sonnet-4-6',
    systemPrompt: '',
    opacity: 0.85,
    topic: 'coding',
    language: 'python',
    overlayBounds: null,
    scrollSpeed: 2,
    fontSize: 14
  }
});

// ─── Window References ────────────────────────────────────────────────────────

let overlayWin = null;
let settingsWin = null;
let selectorWin = null;
let tray = null;

// ─── Overlay Window ───────────────────────────────────────────────────────────

function createOverlayWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: sw } = primaryDisplay.workAreaSize;

  const defaultBounds = { x: Math.floor(sw * 0.05), y: 0, width: Math.floor(sw * 0.90), height: 220 };
  const savedBounds = store.get('overlayBounds') || defaultBounds;

  overlayWin = new BrowserWindow({
    x: savedBounds.x,
    y: savedBounds.y,
    width: savedBounds.width,
    height: savedBounds.height,
    minWidth: 400,
    minHeight: 120,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  // Makes overlay invisible in screen sharing (Windows 10 2004+)
  overlayWin.setContentProtection(true);
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Start in passthrough mode — clicks fall through to the window below
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  overlayWin.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));

  overlayWin.on('resize', persistBounds);
  overlayWin.on('move', persistBounds);
  overlayWin.on('closed', () => { overlayWin = null; });
}

function persistBounds() {
  if (overlayWin && !overlayWin.isDestroyed()) {
    store.set('overlayBounds', overlayWin.getBounds());
  }
}

// ─── Settings Window ──────────────────────────────────────────────────────────

function createSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.focus();
    return;
  }

  settingsWin = new BrowserWindow({
    width: 540,
    height: 700,
    frame: true,
    resizable: false,
    alwaysOnTop: false,
    title: 'Interview Assistant — Settings',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}

// ─── Region Selector Window ───────────────────────────────────────────────────

function openRegionSelector() {
  if (selectorWin && !selectorWin.isDestroyed()) return;

  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.bounds;

  selectorWin = new BrowserWindow({
    x, y, width, height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  selectorWin.setAlwaysOnTop(true, 'screen-saver');
  selectorWin.loadFile(path.join(__dirname, 'renderer', 'selector.html'));
  selectorWin.on('closed', () => { selectorWin = null; });
}

// ─── System Tray ──────────────────────────────────────────────────────────────

function createTray() {
  let iconImg;
  try {
    iconImg = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.ico'));
    if (iconImg.isEmpty()) throw new Error('empty');
  } catch {
    iconImg = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAAAdgAAAHYBTnsmCAAAABl0RVh0U29mdHdhcmUAd3d3Lmlua3NjYXBlLm9yZ5vuPBoAAABVSURBVDiNY/z//z8DJYCJgULAqoFBDQAAAABJRU5ErkJggg=='
    );
  }

  tray = new Tray(iconImg);
  tray.setToolTip('Interview Assistant');

  const menu = Menu.buildFromTemplate([
    { label: 'Show Overlay', click: () => { overlayWin?.show(); overlayWin?.setAlwaysOnTop(true, 'screen-saver'); } },
    { label: 'Settings', click: () => createSettingsWindow() },
    { type: 'separator' },
    { label: 'Quit', click: () => app.exit(0) }
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    overlayWin?.show();
    overlayWin?.setAlwaysOnTop(true, 'screen-saver');
  });
}

// ─── Screen Capture ───────────────────────────────────────────────────────────

async function captureFullScreen() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.size;
  const sf = primaryDisplay.scaleFactor;

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.floor(width * sf), height: Math.floor(height * sf) }
  });

  if (!sources.length) throw new Error('No screen source found');
  const src = sources.find(s => /entire screen|screen 1/i.test(s.name)) || sources[0];

  const dataUrl = src.thumbnail.toDataURL();
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  return { base64, mediaType: 'image/png' };
}

async function captureRegion(bounds) {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.size;
  const sf = primaryDisplay.scaleFactor;

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.floor(width * sf), height: Math.floor(height * sf) }
  });

  if (!sources.length) throw new Error('No screen source found');
  const src = sources.find(s => /entire screen|screen 1/i.test(s.name)) || sources[0];

  const physBounds = {
    x: Math.floor(bounds.x * sf),
    y: Math.floor(bounds.y * sf),
    width: Math.floor(bounds.width * sf),
    height: Math.floor(bounds.height * sf)
  };

  const cropped = src.thumbnail.crop(physBounds);
  const resized = resizeIfNeeded(cropped);
  const base64 = resized.toDataURL().replace(/^data:image\/png;base64,/, '');
  return { base64, mediaType: 'image/png' };
}

function resizeIfNeeded(img) {
  const { width, height } = img.getSize();
  const max = 1568;
  if (width <= max && height <= max) return img;
  const ratio = Math.min(max / width, max / height);
  return img.resize({ width: Math.floor(width * ratio), height: Math.floor(height * ratio), quality: 'good' });
}

// ─── Claude API ───────────────────────────────────────────────────────────────

async function callClaudeVision(base64, mediaType) {
  const apiKey = store.get('apiKey');
  const model = store.get('model');
  const topic = store.get('topic');
  const language = store.get('language');
  const customPrompt = store.get('systemPrompt');

  const systemPrompt = customPrompt || DEFAULT_SYSTEM_PROMPT;
  let topicInstruction = TOPIC_INSTRUCTIONS[topic] || TOPIC_INSTRUCTIONS.coding;
  if (topic === 'language') {
    topicInstruction = `This is a ${language}-specific question. Focus on ${language} idioms, best practices, and common gotchas.`;
  }

  const body = {
    model,
    max_tokens: 2048,
    system: systemPrompt,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
        { type: 'text', text: `${topicInstruction}\n\nAnalyze the interview problem shown in this screenshot and provide a complete, structured answer.` }
      ]
    }]
  };

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Claude API ${res.status}: ${err.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data.content[0].text;
}

// ─── Core Capture + Analyze Flow ──────────────────────────────────────────────

async function captureAndAnalyze(mode, regionBounds = null) {
  const apiKey = store.get('apiKey');
  if (!apiKey || !apiKey.trim()) {
    overlayWin?.webContents.send('show-error', 'API key not set. Press Ctrl+Shift+S to open Settings.');
    return;
  }

  overlayWin?.webContents.send('analysis-start');

  try {
    overlayWin?.webContents.send('analysis-progress', 'Capturing screen...');

    let base64, mediaType;
    if (mode === 'full') {
      ({ base64, mediaType } = await captureFullScreen());
    } else {
      ({ base64, mediaType } = await captureRegion(regionBounds));
    }

    overlayWin?.webContents.send('analysis-progress', 'Analyzing with Claude...');
    const result = await callClaudeVision(base64, mediaType);
    overlayWin?.webContents.send('analysis-complete', result);
  } catch (err) {
    overlayWin?.webContents.send('show-error', err.message);
  }
}

// ─── IPC Handlers ─────────────────────────────────────────────────────────────

function registerIpcHandlers() {
  ipcMain.handle('capture:full', async () => {
    await captureAndAnalyze('full');
  });

  ipcMain.handle('open-region-selector', () => {
    openRegionSelector();
  });

  ipcMain.handle('region:selected', async (_, bounds) => {
    if (selectorWin && !selectorWin.isDestroyed()) {
      selectorWin.close();
      selectorWin = null;
    }
    await captureAndAnalyze('region', bounds);
  });

  ipcMain.handle('region:cancel', () => {
    if (selectorWin && !selectorWin.isDestroyed()) {
      selectorWin.close();
      selectorWin = null;
    }
  });

  ipcMain.handle('settings:getAll', () => store.store);

  ipcMain.handle('settings:set', (_, key, value) => {
    store.set(key, value);
    if (key === 'opacity' && overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send('opacity-changed', value);
    }
  });

  ipcMain.handle('open-settings', () => createSettingsWindow());

  ipcMain.handle('overlay:toggle', () => {
    if (!overlayWin) return;
    if (overlayWin.isVisible()) {
      overlayWin.hide();
    } else {
      overlayWin.show();
      overlayWin.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  ipcMain.handle('overlay:setPassthrough', (_, enable) => {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.setIgnoreMouseEvents(enable, { forward: true });
    }
  });

  ipcMain.handle('overlay:setPosition', (_, x, y) => {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.setPosition(Math.round(x), Math.round(y));
    }
  });

  let dragOrigin = null;
  ipcMain.handle('overlay:dragStart', () => {
    if (overlayWin && !overlayWin.isDestroyed()) {
      const [x, y] = overlayWin.getPosition();
      dragOrigin = { x, y };
    }
  });
  ipcMain.handle('overlay:dragMove', (_, dx, dy) => {
    if (overlayWin && !overlayWin.isDestroyed() && dragOrigin) {
      overlayWin.setPosition(Math.round(dragOrigin.x + dx), Math.round(dragOrigin.y + dy));
    }
  });
  ipcMain.handle('overlay:dragEnd', () => {
    dragOrigin = null;
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.setIgnoreMouseEvents(true, { forward: true });
    }
  });
}

// ─── Global Hotkeys ───────────────────────────────────────────────────────────

function registerHotkeys() {
  const hotkeys = [
    ['CommandOrControl+Shift+Space', () => captureAndAnalyze('full')],
    ['CommandOrControl+Shift+R', () => openRegionSelector()],
    ['CommandOrControl+Shift+H', () => {
      if (!overlayWin) return;
      if (overlayWin.isVisible()) {
        overlayWin.hide();
      } else {
        overlayWin.show();
        overlayWin.setAlwaysOnTop(true, 'screen-saver');
      }
    }],
    ['CommandOrControl+Shift+S', () => createSettingsWindow()],
    ['CommandOrControl+Shift+Down', () => overlayWin?.webContents.send('scroll', 120)],
    ['CommandOrControl+Shift+Up',   () => overlayWin?.webContents.send('scroll', -120)]
  ];

  for (const [key, fn] of hotkeys) {
    const ok = globalShortcut.register(key, fn);
    if (!ok) console.warn(`Failed to register hotkey: ${key}`);
  }
}

// ─── App Lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  createOverlayWindow();
  createTray();
  registerHotkeys();
  registerIpcHandlers();

  app.on('activate', () => {
    if (!overlayWin) createOverlayWindow();
  });
});

app.on('window-all-closed', (e) => {
  e.preventDefault();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
