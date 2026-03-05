'use strict';

let isDrawing = false;
let startX = 0;
let startY = 0;

const selEl = document.getElementById('selection');
const hintEl = document.getElementById('hint');
const coordsEl = document.getElementById('coords');

document.addEventListener('mousedown', (e) => {
  isDrawing = true;
  startX = e.clientX;
  startY = e.clientY;
  hintEl.style.display = 'none';
  selEl.style.display = 'block';
  updateRect(e.clientX, e.clientY);
});

document.addEventListener('mousemove', (e) => {
  if (!isDrawing) return;
  updateRect(e.clientX, e.clientY);
  const w = Math.abs(e.clientX - startX);
  const h = Math.abs(e.clientY - startY);
  coordsEl.textContent = `${w} × ${h}`;
});

document.addEventListener('mouseup', async (e) => {
  if (!isDrawing) return;
  isDrawing = false;

  const bounds = {
    x: Math.min(startX, e.clientX),
    y: Math.min(startY, e.clientY),
    width: Math.abs(e.clientX - startX),
    height: Math.abs(e.clientY - startY)
  };

  if (bounds.width < 20 || bounds.height < 20) {
    await window.electronAPI.cancelRegion();
    return;
  }

  await window.electronAPI.selectRegion(bounds);
});

document.addEventListener('keydown', async (e) => {
  if (e.key === 'Escape') {
    await window.electronAPI.cancelRegion();
  }
});

function updateRect(x, y) {
  const left = Math.min(x, startX);
  const top = Math.min(y, startY);
  const width = Math.abs(x - startX);
  const height = Math.abs(y - startY);

  selEl.style.left   = left + 'px';
  selEl.style.top    = top + 'px';
  selEl.style.width  = width + 'px';
  selEl.style.height = height + 'px';
}
