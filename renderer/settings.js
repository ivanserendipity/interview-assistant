'use strict';

const $ = id => document.getElementById(id);

// ── Load saved settings ───────────────────────────────────────────────────────

window.electronAPI.getSettings().then(s => {
  $('api-key').value       = s.apiKey || '';
  $('model').value         = s.model  || 'claude-sonnet-4-6';
  $('topic').value         = s.topic  || 'coding';
  $('language').value      = s.language || 'python';
  $('system-prompt').value = s.systemPrompt || '';

  const pct = Math.round((s.opacity ?? 0.92) * 100);
  $('opacity').value       = pct;
  $('opacity-label').textContent = pct + '%';
});

// ── Opacity slider: live preview ──────────────────────────────────────────────

$('opacity').addEventListener('input', (e) => {
  const pct = e.target.value;
  $('opacity-label').textContent = pct + '%';
  window.electronAPI.setSetting('opacity', pct / 100);
});

// ── Toggle API key visibility ─────────────────────────────────────────────────

$('btn-toggle-key').addEventListener('click', () => {
  const input = $('api-key');
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  $('btn-toggle-key').textContent = isHidden ? 'Hide' : 'Show';
});

// ── Save all settings ─────────────────────────────────────────────────────────

$('btn-save').addEventListener('click', async () => {
  const settings = {
    apiKey:       $('api-key').value.trim(),
    model:        $('model').value,
    topic:        $('topic').value,
    language:     $('language').value,
    opacity:      parseInt($('opacity').value, 10) / 100,
    systemPrompt: $('system-prompt').value.trim()
  };

  for (const [key, value] of Object.entries(settings)) {
    await window.electronAPI.setSetting(key, value);
  }

  const status = $('save-status');
  status.textContent = '✓ Saved';
  setTimeout(() => { status.textContent = ''; }, 2500);
});
