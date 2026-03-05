'use strict';

const panels = {
  idle:    document.getElementById('panel-idle'),
  loading: document.getElementById('panel-loading'),
  result:  document.getElementById('panel-result'),
  error:   document.getElementById('panel-error')
};

let rawMarkdown = '';
let scrollSpeed = 2;
let fontSize = 14;
let scrollTimer = null;
let isPlaying = false;

function showPanel(name) {
  for (const [k, el] of Object.entries(panels)) {
    el.classList.toggle('hidden', k !== name);
  }
}

// ── Teleprompter ──────────────────────────────────────────────────────────────

const content = document.getElementById('hud-content');
const progressBar = document.getElementById('scroll-progress');
const playBtn = document.getElementById('btn-play');
const speedLabel = document.getElementById('speed-label');

function startScroll() {
  if (scrollTimer) return;
  isPlaying = true;
  playBtn.textContent = '⏸';
  playBtn.classList.add('active');
  scrollTimer = setInterval(() => {
    content.scrollTop += scrollSpeed;
    updateProgress();
    if (content.scrollTop + content.clientHeight >= content.scrollHeight - 2) stopScroll();
  }, 30);
}

function stopScroll() {
  isPlaying = false;
  clearInterval(scrollTimer);
  scrollTimer = null;
  playBtn.textContent = '▶';
  playBtn.classList.remove('active');
}

function toggleScroll() {
  if (isPlaying) stopScroll(); else startScroll();
}

function updateProgress() {
  const max = content.scrollHeight - content.clientHeight;
  progressBar.style.width = (max > 0 ? (content.scrollTop / max) * 100 : 0) + '%';
}

content.addEventListener('scroll', updateProgress);

// ── Font size ─────────────────────────────────────────────────────────────────

function setFontSize(size) {
  fontSize = Math.min(22, Math.max(10, size));
  document.documentElement.style.setProperty('--font-size', fontSize + 'px');
  window.electronAPI.setSetting('fontSize', fontSize);
}

// ── Markdown → HTML ───────────────────────────────────────────────────────────

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
}

function mdToHtml(md) {
  if (!md || !md.trim()) return '';
  let html = '', inCode = false, codeLang = '', codeLines = [], inList = false;

  for (const line of md.split('\n')) {
    if (!inCode && /^```/.test(line)) {
      if (inList) { html += '</ul>'; inList = false; }
      inCode = true; codeLang = line.replace(/^```/, '').trim(); codeLines = []; continue;
    }
    if (inCode && /^```/.test(line)) {
      html += `<pre><code class="lang-${esc(codeLang)}">${esc(codeLines.join('\n'))}</code></pre>`;
      inCode = false; continue;
    }
    if (inCode) { codeLines.push(line); continue; }

    if (/^### /.test(line)) { if (inList) { html += '</ul>'; inList = false; } html += `<h3>${inline(line.slice(4))}</h3>`; continue; }
    if (/^## /.test(line))  { if (inList) { html += '</ul>'; inList = false; } html += `<h2>${inline(line.slice(3))}</h2>`; continue; }
    if (/^# /.test(line))   { if (inList) { html += '</ul>'; inList = false; } html += `<h1>${inline(line.slice(2))}</h1>`; continue; }

    if (/^[-*] /.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inline(line.slice(2))}</li>`; continue;
    }

    if (!line.trim()) { if (inList) { html += '</ul>'; inList = false; } continue; }
    if (inList) { html += '</ul>'; inList = false; }
    html += `<p>${inline(line)}</p>`;
  }

  if (inList) html += '</ul>';
  if (inCode) html += `<pre><code>${esc(codeLines.join('\n'))}</code></pre>`;
  return html;
}

// ── Render ────────────────────────────────────────────────────────────────────

function renderResult(md) {
  rawMarkdown = md;
  stopScroll();
  content.innerHTML = mdToHtml(md);
  content.scrollTop = 0;
  updateProgress();
  showPanel('result');
  setTimeout(() => startScroll(), 1200);
}

// ── IPC events ────────────────────────────────────────────────────────────────

window.electronAPI.onAnalysisStart(() => {
  stopScroll();
  showPanel('loading');
  document.getElementById('loading-msg').textContent = 'Capturing...';
});

window.electronAPI.onAnalysisProgress(msg => {
  document.getElementById('loading-msg').textContent = msg;
});

window.electronAPI.onAnalysisComplete(md => renderResult(md));

window.electronAPI.onError(msg => {
  document.getElementById('error-msg').textContent = msg;
  showPanel('error');
});

window.electronAPI.onOpacityChanged(val => { document.body.style.opacity = val; });

window.electronAPI.onScroll(delta => {
  stopScroll();
  content.scrollTop += delta;
  updateProgress();
});

// ── Passthrough + JS drag ─────────────────────────────────────────────────────
// Native -webkit-app-region drag doesn't work in passthrough mode, so we
// implement drag manually. mousedown/mousemove are forwarded to the renderer
// even when setIgnoreMouseEvents(true, { forward: true }) is active.

const controlbar = document.getElementById('controlbar');

let dragging = false;
let dragStartX = 0, dragStartY = 0;

document.addEventListener('mousemove', e => {
  if (dragging) return;  // don't toggle passthrough mid-drag
  const overBar = e.clientY <= controlbar.getBoundingClientRect().bottom;
  controlbar.classList.toggle('active', overBar);
  window.electronAPI.setPassthrough(!overBar);
});

document.addEventListener('mouseleave', () => {
  if (dragging) return;
  controlbar.classList.remove('active');
  window.electronAPI.setPassthrough(true);
});

// Drag starts on the spacer — works even in passthrough mode because
// { forward: true } forwards mousedown/mousemove to the renderer
document.querySelector('.cb-spacer').addEventListener('mousedown', async (e) => {
  e.preventDefault();
  dragging = true;
  dragStartX = e.screenX;
  dragStartY = e.screenY;

  await window.electronAPI.setPassthrough(false);
  await window.electronAPI.dragStart();   // main records current window origin

  const onMove = (e) => {
    const dx = e.screenX - dragStartX;
    const dy = e.screenY - dragStartY;
    window.electronAPI.dragMove(dx, dy);
  };

  const onUp = async () => {
    dragging = false;
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    await window.electronAPI.dragEnd();   // main re-enables passthrough
  };

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
});

// ── Buttons ───────────────────────────────────────────────────────────────────

document.getElementById('btn-capture').addEventListener('click', () => window.electronAPI.captureScreen());
document.getElementById('btn-region').addEventListener('click', () => window.electronAPI.openRegionSelector());
document.getElementById('btn-settings').addEventListener('click', () => window.electronAPI.openSettings());
document.getElementById('btn-hide').addEventListener('click', () => window.electronAPI.toggleOverlay());
document.getElementById('btn-dismiss').addEventListener('click', () => showPanel('idle'));
document.getElementById('btn-play').addEventListener('click', toggleScroll);

document.getElementById('btn-scroll-up').addEventListener('click', () => { stopScroll(); content.scrollTop -= 80; updateProgress(); });
document.getElementById('btn-scroll-down').addEventListener('click', () => { stopScroll(); content.scrollTop += 80; updateProgress(); });

document.getElementById('btn-slower').addEventListener('click', () => {
  scrollSpeed = Math.max(1, scrollSpeed - 1);
  speedLabel.textContent = scrollSpeed + '×';
  window.electronAPI.setSetting('scrollSpeed', scrollSpeed);
});
document.getElementById('btn-faster').addEventListener('click', () => {
  scrollSpeed = Math.min(10, scrollSpeed + 1);
  speedLabel.textContent = scrollSpeed + '×';
  window.electronAPI.setSetting('scrollSpeed', scrollSpeed);
});

document.getElementById('btn-font-up').addEventListener('click', () => setFontSize(fontSize + 1));
document.getElementById('btn-font-down').addEventListener('click', () => setFontSize(fontSize - 1));

document.getElementById('btn-copy').addEventListener('click', () => {
  if (rawMarkdown) navigator.clipboard.writeText(rawMarkdown).catch(() => {});
});
document.getElementById('btn-clear').addEventListener('click', () => {
  stopScroll(); rawMarkdown = ''; content.innerHTML = ''; showPanel('idle');
});

document.addEventListener('keydown', e => {
  if (e.code === 'Space' && !e.target.matches('input, textarea')) {
    e.preventDefault();
    if (!panels.result.classList.contains('hidden')) toggleScroll();
  }
});

// ── Init ──────────────────────────────────────────────────────────────────────

window.electronAPI.getSettings().then(s => {
  if (s.opacity != null) document.body.style.opacity = s.opacity;
  if (s.fontSize) setFontSize(s.fontSize);
  if (s.scrollSpeed) { scrollSpeed = s.scrollSpeed; speedLabel.textContent = scrollSpeed + '×'; }
});
