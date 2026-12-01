import { createPageLoader } from './page-loader.js';
import { newTheme } from './new-theme.js';
import { submissionDraft } from './submission-draft.js';
import { apiRoot, parseSubmission } from './submissions.js';
import { preparePreset } from './presets.js';
import { roles, modes, parseTheme, colorHex, setThemeColor, copyAppearanceColors, colorCss } from './theme.js';
import { previewMarkup } from './preview.js';
import { devices, fitDevice, tabletComparisonScale } from './devices.js';
import { createThemeFile, canShareFile, shareThemeFile, downloadThemeFile } from './files.js';

/* ==============================
   EDITOR STATE
   ============================== */

const $ = selector => document.querySelector(selector);
const draftKey = 'paperback-theme-editor-ui.draft.v1';
const appearanceKey = 'paperback-theme-editor-ui.appearance.v1';
const deviceKey = 'paperback-theme-editor-ui.device.v1';
let family = 'iPhone';
let model = 'iPhone 14 Pro';
let landscape = false;
let sizing = 'compare';
let appearanceTimer;
let theme;
let starter;
let mode = 'lightColor';
let screen = 'home';
let selected = 'accent';
let changed = false;
let draftSaved = true;
const invalid = new Set();

function status(message, error = false) {
  $('#status').textContent = message;
  $('#status').classList.toggle('error', error);
}

function saveDraft(announce = false) {
  try {
    localStorage.setItem(draftKey, JSON.stringify({ name: $('#theme-name').value, theme }));
    draftSaved = true;
    if (announce) status('Draft saved in this browser. Export a .pbcolors file to keep a separate copy.');
  } catch {
    draftSaved = false;
    status('This browser could not save the draft. Export a file to keep your work.', true);
  }
}

function updateExportState() {
  $('#export').disabled = invalid.size > 0;
  $('#download').disabled = invalid.size > 0;
  $('#save').disabled = invalid.size > 0;
  $('#submit-theme').disabled = invalid.size > 0;
}

function recordChange() {
  changed = true;
  saveDraft();
  if (draftSaved) status(invalid.size ? 'Fix the marked values before saving or exporting. The preview uses the last valid colors.' : 'Draft saved in this browser. Both appearances will be exported.', invalid.size > 0);
}

function canReplace() {
  return !(changed || invalid.size) || window.confirm('Replace the current theme? Export it first if you want to keep a separate copy. Incomplete entries will be discarded.');
}

/* ==============================
   COLOR CONTROLS AND INDEX
   ============================== */

function selectRole(key) {
  selected = key;
  document.querySelectorAll('.color-row').forEach(row => row.classList.toggle('selected', row.id === `role-${key}`));
  markPreview();
}

function buildFields() {
  $('#color-fields').replaceChildren();
  for (const [key, label, description] of roles) {
    const row = document.createElement('section');
    row.className = 'color-row';
    row.id = `role-${key}`;
    row.tabIndex = -1;
    row.innerHTML = `<h3>${label}</h3><p id="help-${key}">${description}</p>
      <div class="color-inputs">
        <label><span>Pick<span class="visually-hidden"> ${label}</span></span><input type="color" id="pick-${key}" aria-describedby="help-${key}"></label>
        <label for="hex-${key}">Hex<span class="visually-hidden"> ${label}</span><input class="hex-input" id="hex-${key}" spellcheck="false" autocomplete="off" maxlength="7" aria-describedby="help-${key} error-${key}"></label>
        <label for="opacity-${key}">Opacity<select id="opacity-${key}" aria-label="Opacity ${label}" aria-describedby="opacity-help help-${key} error-${key}">
          ${[0, .1, .2, .25, .3, .4, .5, .6, .7, .75, .8, .9, 1].map(value => `<option value="${value}">${value} (${Math.round(value * 100)}%)${value === 0 ? ' Clear' : value === 1 ? ' Solid' : ''}</option>`).join('')}
          <option value="custom">Custom</option></select>
          <input id="alpha-${key}" aria-label="Custom opacity ${label}, decimal from 0 to 1" type="number" min="0" max="1" step="any" aria-describedby="opacity-help help-${key} error-${key}" hidden></label>
      </div><p id="error-${key}" class="field-error" aria-live="polite"></p>`;
    const color = theme[key][mode];
    const picker = row.querySelector('input[type=color]');
    const hex = row.querySelector('.hex-input');
    const alpha = row.querySelector('input[type=number]');
    const opacity = row.querySelector('select');
    picker.value = colorHex(color);
    hex.value = colorHex(color);
    alpha.value = color.alpha;
    opacity.value = [...opacity.options].some(option => option.value === String(color.alpha)) ? String(color.alpha) : 'custom';
    alpha.hidden = opacity.value !== 'custom';
    const errors = new Map();
    function edit(input, action) {
      try {
        action();
        errors.delete(input.id);
        invalid.delete(input.id);
        input.removeAttribute('aria-invalid');
        updatePreviewColors();
        recordChange();
      } catch (error) {
        errors.set(input.id, error.message);
        invalid.add(input.id);
        input.setAttribute('aria-invalid', 'true');
        status('Fix the marked values before saving or exporting. The preview uses the last valid colors.', true);
      }
      row.querySelector('.field-error').textContent = [...errors.values()].join(' ');
      updateExportState();
    }
    hex.addEventListener('input', () => edit(hex, () => { setThemeColor(theme, key, mode, 'hex', hex.value, $('#apply-both').checked); picker.value = colorHex(color); }));
    alpha.addEventListener('input', () => edit(alpha, () => setThemeColor(theme, key, mode, 'alpha', alpha.value, $('#apply-both').checked)));
    opacity.addEventListener('change', () => {
      alpha.hidden = opacity.value !== 'custom';
      if (opacity.value === 'custom') { alpha.focus(); return; }
      alpha.value = opacity.value;
      edit(alpha, () => setThemeColor(theme, key, mode, 'alpha', opacity.value, $('#apply-both').checked));
    });
    picker.addEventListener('input', () => edit(hex, () => { setThemeColor(theme, key, mode, 'hex', picker.value, $('#apply-both').checked); hex.value = colorHex(color); }));
    row.addEventListener('focusin', () => selectRole(key));
    $('#color-fields').append(row);
  }
  selectRole(selected);
}

/* ==============================
   PREVIEW SCREENS
   ============================== */

function renderPreview() {
  $('#phone').innerHTML = `<div class="device-screen">${previewMarkup(screen, $('#loading').checked)}</div>`;
  $('#phone').querySelector('.device-screen').dataset.screen = screen;
  sizeDevice();
  updatePreviewColors();
  markPreview();
}

/* ==============================
   DEVICE SELECTION
   ============================== */

function populateModels() {
  $('#device-family').value = family;
  $('#device-model').replaceChildren(...devices[family].map(device => {
    const option = document.createElement('option');
    option.value = device.id;
    option.textContent = device.name;
    return option;
  }));
  if (!devices[family].some(device => device.id === model)) model = devices[family][0].id;
  $('#device-model').value = model;
}

function sizeDevice() {
  const device = devices[family].find(device => device.id === model);
  const expanded = family === 'iPad' || model === 'iPhone Duo (open)';
  $('.workspace').classList.toggle('tablet-layout', expanded);
  $('#sizing-control').hidden = family !== 'iPad';
  $('#preview-sizing').value = sizing;
  const maxHeight = Math.max(450, Math.min(720, window.innerHeight - 270));
  const { width, height, scale, outerWidth, outerHeight } = fitDevice(device, {
    landscape,
    availableWidth: $('.preview-mat').clientWidth,
    availableHeight: expanded ? Infinity : maxHeight,
    scaleLimit: family === 'iPad' && sizing === 'compare'
      ? tabletComparisonScale(device, { landscape, availableWidth: $('.preview-mat').clientWidth }) : 1
  });
  const phone = $('#phone');
  phone.dataset.frame = device.frame;
  phone.classList.toggle('wide-device', expanded);
  phone.style.width = `${outerWidth}px`;
  phone.style.height = `${outerHeight}px`;
  phone.style.setProperty('--device-width', `${width}px`);
  phone.style.setProperty('--device-height', `${height}px`);
  phone.style.setProperty('--device-scale', scale);
  phone.setAttribute('aria-label', `${device.name} Paperback-style preview`);
  $('#device-note').textContent = `${device.name}. ${width > height ? 'Landscape' : 'Portrait'}. ${width} x ${height} layout points, shown at ${Math.round(scale * 100)}%.${family === 'iPad' ? (sizing === 'compare' ? ' Shared screen-size comparison.' : ' Each model fills the available space.') : ''}`;
}

function changeDevice() {
  try { localStorage.setItem(deviceKey, JSON.stringify({ family, model, landscape, sizing })); }
  catch { status('Device changed, but this browser could not remember the choice.', true); }
  sizeDevice();
}

$('#device-family').addEventListener('change', event => {
  family = event.target.value;
  populateModels();
  changeDevice();
});
$('#device-model').addEventListener('change', event => { model = event.target.value; changeDevice(); });
$('#rotate-device').addEventListener('click', () => { landscape = !landscape; changeDevice(); });
$('#preview-sizing').addEventListener('change', event => { sizing = event.target.value; changeDevice(); });
new ResizeObserver(() => { if (theme) sizeDevice(); }).observe($('.preview-mat'));
window.addEventListener('resize', () => { if (theme) sizeDevice(); });

function updatePreviewColors() {
  for (const [key] of roles) $('#phone').style.setProperty(`--${key}`, colorCss(theme[key][mode]));
}

function markPreview() {
  const highlight = $('#highlight').checked;
  document.querySelectorAll('#phone [data-colors]').forEach(node => node.classList.toggle('marked', highlight && node.dataset.colors.split(' ').includes(selected)));
  const [, label, description] = roles.find(([key]) => key === selected);
  $('#selection-note').textContent = `${label}: ${description} ${highlight ? 'Dashed outlines mark the sample areas.' : 'Enable highlighting to mark the sample areas.'}`;
}

/* ==============================
   IMPORT, EXPORT, AND DRAFTS
   ============================== */

function clearPresetSelection() {
  $('#preset-choice').value = '';
  $('#preset-credit').replaceChildren();
  $('#preset-adjustments').textContent = 'Choose a preset to see any adjustments.';
}

$('#new-theme').addEventListener('click', () => {
  if (!canReplace()) return;
  theme = newTheme();
  invalid.clear();
  changed = false;
  $('#theme-name').value = 'My theme';
  clearPresetSelection();
  buildFields();
  renderPreview();
  updateExportState();
  saveDraft();
  if (draftSaved) status('New theme started. Both appearances use neutral colors, with no preset credit. Draft saved in this browser.');
});

$('#import').addEventListener('click', () => { $('#file').value = ''; $('#file').click(); });
$('#file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error('Choose a theme smaller than 1 MB.');
    const imported = parseTheme(await file.text());
    if (!canReplace()) return;
    theme = imported;
    clearPresetSelection();
    invalid.clear();
    $('#theme-name').value = file.name.replace(/\.(pbcolors|json)$/i, '');
    changed = false;
    buildFields();
    renderPreview();
    updateExportState();
    saveDraft();
    if (draftSaved) status('Theme imported. Extra fields and original color precision are preserved. Draft saved in this browser.');
  } catch (error) { status(`Import failed. ${error.message}`, true); }
});

function downloadTheme() {
  if (invalid.size) return;
  downloadThemeFile(createThemeFile(theme, $('#theme-name').value));
  changed = false;
  status('Download requested. On iPhone or iPad, check Safari Downloads or Files. Keep the .pbcolors extension, then share the file with Paperback.');
}

$('#download').addEventListener('click', downloadTheme);
$('#export').addEventListener('click', async () => {
  if (invalid.size) return;
  const file = createThemeFile(theme, $('#theme-name').value);
  if (!canShareFile(file)) { downloadTheme(); return; }
  const result = await shareThemeFile(file);
  if (result === 'shared') {
    changed = false;
    status('File handed to the share sheet. Use Paperback if listed, or Save to Files. This does not confirm installation in Paperback.');
  } else if (result === 'cancelled') {
    status('Sharing closed. Your theme is still here. Export again or choose Download file.');
  } else {
    $('#download').hidden = false;
    status('File sharing is unavailable. Choose Download file, then find the theme in Files or your browser downloads.', true);
  }
});

$('#save').addEventListener('click', () => saveDraft(true));
$('#theme-name').addEventListener('input', () => { if (theme) recordChange(); });
$('#reset').addEventListener('click', () => {
  if (!canReplace()) return;
  theme = structuredClone(starter);
  clearPresetSelection();
  $('#theme-name').value = 'My theme';
  invalid.clear();
  changed = false;
  buildFields();
  renderPreview();
  updateExportState();
  saveDraft();
  if (draftSaved) status('Starter colors restored. Draft saved in this browser.');
});

function applyAppearance() {
  $('#appearance-toggle').setAttribute('aria-label', mode === 'darkColor' ? 'Switch to light appearance' : 'Switch to dark appearance');
  document.documentElement.dataset.appearance = mode === 'darkColor' ? 'dark' : 'light';
  document.querySelectorAll('[data-mode]').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.mode === mode)));
  $('#mode-label').textContent = mode === modes[0] ? 'Light appearance' : 'Dark appearance';
  $('#preview-mode').textContent = mode === modes[0] ? 'Light' : 'Dark';
}

function applyCurrentColorsToBoth() {
  if (!theme || invalid.size) {
    status('Fix the marked values before applying the palette to both appearances.', true);
    return false;
  }
  copyAppearanceColors(theme, mode);
  updatePreviewColors();
  recordChange();
  if (draftSaved) status(`${mode === 'darkColor' ? 'Dark' : 'Light'} palette and opacity applied to both appearances. Draft saved in this browser.`);
  return true;
}

$('#apply-both').addEventListener('change', event => {
  if (event.target.checked && !applyCurrentColorsToBoth()) event.target.checked = false;
});

$('#appearance-toggle').addEventListener('click', () => {
  document.querySelector(`[data-mode="${mode === 'darkColor' ? 'lightColor' : 'darkColor'}"]`).click();
});

document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
  if (invalid.size) { status('Fix the marked values before switching appearances.', true); return; }
  if (mode === button.dataset.mode) return;
  clearTimeout(appearanceTimer);
  document.documentElement.classList.add('appearance-changing');
  // Enable the transition before applying the next palette.
  void document.documentElement.offsetWidth;
  mode = button.dataset.mode;
  applyAppearance();
  try { localStorage.setItem(appearanceKey, mode); }
  catch { status('Appearance changed, but this browser could not remember the choice for next time.', true); }
  buildFields();
  updatePreviewColors();
  appearanceTimer = setTimeout(() => document.documentElement.classList.remove('appearance-changing'), 1500);
}));

document.querySelectorAll('[data-screen]').forEach(button => button.addEventListener('click', () => {
  screen = button.dataset.screen;
  document.querySelectorAll('[data-screen]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  renderPreview();
}));
$('#loading').addEventListener('change', renderPreview);
$('#highlight').addEventListener('change', markPreview);
window.addEventListener('beforeunload', event => {
  if (invalid.size || !draftSaved) { event.preventDefault(); event.returnValue = ''; }
});

async function start() {
  try {
    const saved = JSON.parse(localStorage.getItem(deviceKey));
    if (saved && Object.hasOwn(devices, saved.family) && devices[saved.family].some(device => device.id === saved.model)) {
      family = saved.family;
      model = saved.model;
      landscape = saved.landscape === true;
      sizing = saved.sizing === 'fill' ? 'fill' : 'compare';
    }
  } catch { /* An unavailable or invalid saved choice uses the default device. */ }
  populateModels();
  try {
    const savedAppearance = localStorage.getItem(appearanceKey);
    if (modes.includes(savedAppearance)) mode = savedAppearance;
  } catch { /* Browsers that block storage can still use the editor. */ }
  applyAppearance();
  try {
    const response = await fetch('examples/default.pbcolors');
    if (!response.ok) throw new Error('The starter theme could not be loaded.');
    starter = parseTheme(await response.text());
    theme = structuredClone(starter);
  clearPresetSelection();
    let message = 'Ready. Changes are saved in this browser. Export to keep a separate copy.';
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const draft = JSON.parse(saved);
        theme = parseTheme(JSON.stringify(draft.theme));
        if (typeof draft.name === 'string') $('#theme-name').value = draft.name;
        changed = true;
        message = 'Your saved draft has been restored. Both appearances are ready to edit.';
      }
    } catch {
      message = 'The saved draft could not be read. Starter colors loaded. Import a backup or begin a new theme.';
    }
    buildFields();
    renderPreview();
    ['new-theme', 'import', 'export', 'download', 'save', 'reset', 'submit-theme'].forEach(id => { $(`#${id}`).disabled = false; });
    $('#download').hidden = !canShareFile(createThemeFile(theme, $('#theme-name').value));
    status(message);
  } catch (error) { status(`${error.message} Reload the page. If it still fails, check the setup instructions in the README.`, true); }
}

/* ==============================
   COMMUNITY PRESETS
   ============================== */

let basePresets;
let presets = [];
let presetFingerprint = '';
let presetsLoading;

function presetIdentity(preset) {
  return preset ? JSON.stringify([preset.issue || null, preset.source, preset.name, preset.creator]) : '';
}

function loadPresets(quiet = false, reloadBase = false) {
  if (!theme) return Promise.resolve(false);
  if (presetsLoading) {
    return reloadBase ? presetsLoading.then(() => loadPresets(quiet, true)) : presetsLoading;
  }
  presetsLoading = readPresetCatalog(quiet, reloadBase).finally(() => { presetsLoading = null; });
  return presetsLoading;
}

async function readPresetCatalog(quiet, reloadBase) {
  const choice = $('#preset-choice');
  const message = $('#preset-status');
  try {
    if (!basePresets || reloadBase) {
      const response = await fetch(`presets/themes.json?_refresh=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('The preset collection could not be loaded.');
      const catalog = await response.json();
      if (!Array.isArray(catalog.themes)) throw new Error('The preset collection is not valid.');
      basePresets = catalog.themes;
    }
    // Pages and an already open tab can retain an older catalog after approval.
    const communityResponse = await fetch(`presets/community.json?_refresh=${Date.now()}`, { cache: 'no-store' });
    if (!communityResponse.ok) throw new Error('Approved community presets could not be loaded.');
    const community = await communityResponse.json();
    if (!Array.isArray(community.themes)) throw new Error('The approved collection is not valid.');
    const fingerprint = JSON.stringify([basePresets, community.themes]);
    if (presets.length && fingerprint === presetFingerprint) return true;
    const updated = [...basePresets, ...community.themes]
      .map(preset => ({ ...preset, ...preparePreset(preset) }))
      .sort((left, right) => left.name.localeCompare(right.name, 'en', { sensitivity: 'base' })
        || left.creator.localeCompare(right.creator, 'en', { sensitivity: 'base' }));
    const selected = choice.value === '' ? '' : presetIdentity(presets[Number(choice.value)]);
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select a preset';
    placeholder.disabled = true;
    placeholder.selected = true;
    choice.replaceChildren(placeholder, ...updated.map((preset, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = `${preset.name} (${preset.creator})`;
      option.selected = Boolean(selected && presetIdentity(preset) === selected);
      return option;
    }));
    // Updating the list must not apply a preset or replace someone's color edits.
    presets = updated;
    presetFingerprint = fingerprint;
    choice.disabled = false;
    message.textContent = `${presets.length} presets available. Both appearances are included.`;
    return true;
  } catch (error) {
    if (!quiet || !presets.length) {
      message.textContent = `${error.message} The editor still works. The collection will be checked again automatically.`;
    }
    return false;
  }
}

$('#preset-choice').addEventListener('change', () => {
  const choice = $('#preset-choice');
  if (!theme || choice.value === '') return;
  const preset = presets[Number(choice.value)];
  if (!preset) return;
  const source = document.createElement('a');
  source.href = preset.source;
  source.textContent = 'Original theme';
  $('#preset-credit').replaceChildren(`Created by ${preset.creator}. `, source);
  $('#preset-adjustments').textContent = preset.adjustments.length
    ? 'Older theme adapted for current exports. Missing button colors use its existing accent and text colors.'
      + (preset.adjustments.some(note => note.startsWith('Limited')) ? ' RGB values outside the supported range are limited to 0 through 1.' : '')
    : 'Original colors preserved. Color names convert to the current format.';
  theme = structuredClone(preset.theme);
  invalid.clear();
  $('#theme-name').value = preset.name;
  changed = true;
  buildFields();
  renderPreview();
  updateExportState();
  saveDraft();
  $('#preset-status').textContent = `${preset.name} loaded. Edit the colors and see the preview above.`;
  if (draftSaved) status(`${preset.name} by ${preset.creator} loaded. Draft saved in this browser.`);
});

function refreshPresetList() {
  if (document.visibilityState === 'visible') loadPresets(true);
}
window.addEventListener('focus', refreshPresetList);
document.addEventListener('visibilitychange', refreshPresetList);
window.addEventListener('storage', event => {
  if (event.key === 'paperback-theme-editor-ui.community-updated.v1') refreshPresetList();
});
setInterval(refreshPresetList, 30000);

async function previewSubmission() {
  const issueNumber = new URLSearchParams(location.search).get('submission');
  if (!issueNumber) return;
  if (!/^[1-9][0-9]{0,8}$/.test(issueNumber)) { status('Invalid submission number.', true); return; }
  try {
    const response = await fetch(`${apiRoot}/issues/${issueNumber}`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error('The submission could not be loaded from GitHub.');
    const submission = parseSubmission(await response.json());
    if (!canReplace()) return;
    theme = submission.theme;
    $('#theme-name').value = submission.name;
    invalid.clear();
    changed = true;
    draftSaved = false;
    buildFields();
    renderPreview();
    updateExportState();
    status(`Reviewing ${submission.name} by ${submission.creator}. This preview is not saved as your draft unless you edit or save it.`);
  } catch (error) { status(error.message, true); }
}

const pageLoader = createPageLoader({
  overlay: $('#page-loader'), page: $('#editor-page'), message: $('#page-loader-message'),
  body: document.body, activeElement: () => document.activeElement
});

async function openEditor() {
  const finish = pageLoader.show();
  try {
    await start();
    if (theme) await loadPresets(false, true);
  } catch (error) { status(error.message, true); }
  finally { await finish(!theme); }
  if (theme) await previewSubmission();
}

window.addEventListener('pagehide', () => pageLoader.suspend());
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    const finish = pageLoader.show();
    // Refresh the catalog on Back/Forward without rebuilding unfinished inputs.
    loadPresets(true, true).finally(() => finish(!theme));
  }
});
openEditor();

/* ==============================
   PREPARED THEME SUBMISSION
   ============================== */

$('#submit-theme').addEventListener('click', () => {
  $('#submit-theme-form').hidden = false;
  $('#submission-status').textContent = '';
  $('#submission-fallback').hidden = true;
  $('#submission-name').focus();
});
$('#cancel-submission').addEventListener('click', () => {
  $('#submit-theme-form').hidden = true;
  $('#submit-theme').focus();
});
$('#submit-theme-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    if (!theme || invalid.size) throw new Error('Fix the marked color values before submitting.');
    if (!$('#submission-permission').checked || !$('#submission-license').checked) {
      throw new Error('Both permission statements must be accepted before submitting.');
    }
    const draft = submissionDraft(theme, { title: $('#submission-name').value,
      name: $('#submission-name').value, creator: $('#submission-creator').value,
      version: $('#submission-version').value });
    // Keep long themes out of URLs that GitHub or mobile browsers may reject.
    if (draft.url.length > 7500) {
      $('#submission-body').value = draft.body;
      const url = new URL('https://github.com/ChimeraGaming/Paperback-Theme-Editor-UI/issues/new');
      url.searchParams.set('title', draft.title);
      $('#submission-github').href = url.href;
      $('#submission-fallback').hidden = false;
      $('#submission-body').focus();
      $('#submission-body').select();
      return;
    }
    window.open(draft.url, '_blank', 'noopener,noreferrer');
    $('#submission-status').textContent = 'GitHub draft requested in a new tab. Review it and choose Create to submit. If no tab opened, allow pop-ups and try again.';
  } catch (error) { $('#submission-status').textContent = error.message; }
});
$('#copy-submission').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#submission-body').value);
    $('#submission-status').textContent = 'Submission copied. Open GitHub and paste it into the description.';
  } catch {
    $('#submission-body').focus(); $('#submission-body').select();
    $('#submission-status').textContent = 'Copy the selected submission text, then paste it into GitHub.';
  }
});
