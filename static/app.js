'use strict';

const COLORS = [
  '#e74c3c', '#3b82f6', '#10b981', '#f59e0b',
  '#8b5cf6', '#06b6d4', '#f97316', '#ec4899',
  '#14b8a6', '#84cc16',
];

const state = {
  folder: null,
  images: [],
  idx: 0,
  labels: [],
  annotations: {},
  editingIdx: null,
};

// ── API ──────────────────────────────────────────────────────────────────────

async function get(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

async function post(path, body) {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

// ── DOM ───────────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

const el = {
  folderSel:     $('folder-select'),
  img:           $('img'),
  emptyState:    $('empty-state'),
  imgFilename:   $('img-filename'),
  counter:       $('counter'),
  labeledStat:   $('labeled-stat'),
  progressFill:  $('progress-fill'),
  btnPrev:       $('btn-prev'),
  btnNext:       $('btn-next'),
  jumpInput:     $('jump-input'),
  btnJump:       $('btn-jump'),
  btnManage:     $('btn-manage'),
  btnFinish:     $('btn-finish'),
  labelBtns:     $('label-btns'),
  noLabelsState: $('no-labels-state'),
  selectionCount: $('selection-count'),
  // manage modal
  newLabel:      $('new-label'),
  btnAdd:        $('btn-add'),
  labelList:     $('label-list'),
  labelListEmpty: $('label-list-empty'),
  btnResetLabels: $('btn-reset-labels'),
  // edit modal
  editInput:     $('edit-input'),
  btnEditSave:   $('btn-edit-save'),
  // export modal
  warnBox:       $('warn-box'),
  btnGotoFirst:  $('btn-goto-first'),
  btnExport:     $('btn-export'),
  exportOk:      $('export-ok'),
};

// ── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  const folders = await get('/api/folders');
  folders.forEach(f => {
    const opt = document.createElement('option');
    opt.value = f;
    opt.textContent = f;
    el.folderSel.appendChild(opt);
  });

  el.folderSel.addEventListener('change', () => loadFolder(el.folderSel.value));
  el.btnPrev.addEventListener('click', () => navigate(-1));
  el.btnNext.addEventListener('click', () => navigate(1));
  el.btnJump.addEventListener('click', jumpTo);
  el.jumpInput.addEventListener('keydown', e => e.key === 'Enter' && jumpTo());
  el.btnManage.addEventListener('click', () => openModal('modal-manage'));
  el.btnFinish.addEventListener('click', openFinish);
  el.btnAdd.addEventListener('click', addLabel);
  el.btnResetLabels.addEventListener('click', resetLabels);
  el.newLabel.addEventListener('keydown', e => e.key === 'Enter' && addLabel());
  el.btnEditSave.addEventListener('click', saveEdit);
  el.editInput.addEventListener('keydown', e => e.key === 'Enter' && saveEdit());
  el.btnExport.addEventListener('click', doExport);
  el.btnGotoFirst.addEventListener('click', gotoFirstUnlabeled);

  document.querySelectorAll('[data-close]').forEach(btn =>
    btn.addEventListener('click', () => closeModal(btn.dataset.close))
  );

  document.addEventListener('keydown', onKey);
}

// ── Folder ───────────────────────────────────────────────────────────────────

async function loadFolder(folder) {
  if (!folder) return;
  state.folder = folder;
  state.images = await get(`/api/images/${folder}`);
  const progress = await get(`/api/progress/${folder}`);
  state.labels = progress.labels || [];
  state.annotations = progress.annotations || {};
  state.idx = 0;

  el.btnManage.disabled = false;
  el.btnFinish.disabled = false;
  el.btnJump.disabled = false;

  renderLabelButtons();

  if (state.images.length === 0) {
    el.img.style.display = 'none';
    el.emptyState.style.display = 'flex';
    el.emptyState.querySelector('.empty-title').textContent = 'No images found';
    el.emptyState.querySelector('.empty-sub').textContent =
      'This folder contains no supported image files.';
    el.imgFilename.textContent = '—';
    el.counter.textContent = '0 of 0';
    el.btnPrev.disabled = true;
    el.btnNext.disabled = true;
    updateProgress();
  } else {
    showImage(0);
  }
}

// ── Image ─────────────────────────────────────────────────────────────────────

function showImage(idx) {
  idx = Math.max(0, Math.min(idx, state.images.length - 1));
  state.idx = idx;
  const filename = state.images[idx];

  el.img.src = `/api/image/${state.folder}/${encodeURIComponent(filename)}`;
  el.img.style.display = 'block';
  el.emptyState.style.display = 'none';
  el.imgFilename.textContent = filename;

  updateCounter();
  updateLabelStates();
}

function navigate(delta) { showImage(state.idx + delta); }

function jumpTo() {
  const n = parseInt(el.jumpInput.value, 10);
  if (n >= 1 && n <= state.images.length) {
    showImage(n - 1);
    el.jumpInput.value = '';
  }
}

function updateCounter() {
  const total = state.images.length;
  const labeled = countLabeled();
  el.counter.textContent = `${state.idx + 1} of ${total}`;
  el.labeledStat.textContent = `${labeled} / ${total} labeled`;
  el.btnPrev.disabled = state.idx === 0;
  el.btnNext.disabled = state.idx >= total - 1;
  updateProgress();
}

function updateProgress() {
  const total = state.images.length;
  const pct = total > 0 ? (countLabeled() / total) * 100 : 0;
  el.progressFill.style.width = pct + '%';
}

function countLabeled() {
  return Object.values(state.annotations).filter(v => v && v.length > 0).length;
}

// ── Label buttons ─────────────────────────────────────────────────────────────

function renderLabelButtons() {
  el.labelBtns.innerHTML = '';
  const has = state.labels.length > 0;

  el.noLabelsState.classList.toggle('visible', !has);

  state.labels.forEach((label, i) => {
    const color = COLORS[i % COLORS.length];
    const [r, g, b] = [1, 3, 5].map(o => parseInt(color.slice(o, o + 2), 16));

    const btn = document.createElement('button');
    btn.className = 'label-btn';
    btn.dataset.label = label;
    btn.style.setProperty('--c', color);
    btn.style.setProperty('--c-a', `rgba(${r},${g},${b},0.14)`);

    const check = document.createElement('span');
    check.className = 'label-check';
    const icon = document.createElement('span');
    icon.className = 'check-icon';
    icon.textContent = '✓';
    check.appendChild(icon);

    const text = document.createElement('span');
    text.className = 'label-text';
    text.textContent = label;

    btn.appendChild(check);
    btn.appendChild(text);

    if (i < 9) {
      const kbd = document.createElement('kbd');
      kbd.textContent = String(i + 1);
      btn.appendChild(kbd);
    }

    btn.addEventListener('click', () => toggleLabel(label));
    el.labelBtns.appendChild(btn);
  });

  updateLabelStates();
}

function updateLabelStates() {
  if (!state.images.length) {
    updateSelectionCount(0);
    return;
  }
  const filename = state.images[state.idx];
  const selected = new Set(state.annotations[filename] || []);

  el.labelBtns.querySelectorAll('.label-btn').forEach(btn =>
    btn.classList.toggle('active', selected.has(btn.dataset.label))
  );

  updateSelectionCount(selected.size);
}

function updateSelectionCount(n) {
  if (n > 0) {
    el.selectionCount.textContent = `${n} label${n > 1 ? 's' : ''} selected`;
    el.selectionCount.className = 'has-selection';
  } else {
    el.selectionCount.textContent = state.images.length ? 'No labels selected' : '';
    el.selectionCount.className = '';
  }
}

async function toggleLabel(label) {
  const filename = state.images[state.idx];
  const current = new Set(state.annotations[filename] || []);
  if (current.has(label)) current.delete(label);
  else current.add(label);
  state.annotations[filename] = [...current];

  updateLabelStates();
  updateCounter();

  await post(`/api/annotation/${state.folder}`, {
    filename,
    labels: state.annotations[filename],
  });
}

// ── Keyboard ──────────────────────────────────────────────────────────────────

function onKey(e) {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (!state.folder || !state.images.length) return;

  if (e.key === 'ArrowLeft')       navigate(-1);
  else if (e.key === 'ArrowRight') navigate(1);
  else {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= state.labels.length) toggleLabel(state.labels[n - 1]);
  }
}

// ── Manage Labels modal ───────────────────────────────────────────────────────

function renderLabelList() {
  el.labelList.innerHTML = '';
  const isEmpty = state.labels.length === 0;
  el.labelListEmpty.classList.toggle('hidden', !isEmpty);
  el.btnResetLabels.classList.toggle('hidden', isEmpty);

  state.labels.forEach((label, i) => {
    const li = document.createElement('li');
    li.className = 'label-item';

    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = COLORS[i % COLORS.length];

    const name = document.createElement('span');
    name.className = 'lname';
    name.textContent = label;

    const actions = document.createElement('div');
    actions.className = 'lactions';

    const editBtn = document.createElement('button');
    editBtn.className = 'btn-edit-lbl';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => openEdit(i));

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-del-lbl';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => deleteLabel(i));

    actions.append(editBtn, delBtn);
    li.append(dot, name, actions);
    el.labelList.appendChild(li);
  });
}

async function addLabel() {
  const name = el.newLabel.value.trim();
  if (!name || state.labels.includes(name)) return;
  state.labels.push(name);
  el.newLabel.value = '';
  await saveAllProgress();
  renderLabelList();
  renderLabelButtons();
}

async function resetLabels() {
  if (!state.labels.length) return;
  if (!confirm(`Delete all ${state.labels.length} labels and clear every annotation?`)) return;
  state.labels = [];
  Object.keys(state.annotations).forEach(fname => { state.annotations[fname] = []; });
  await saveAllProgress();
  renderLabelList();
  renderLabelButtons();
  updateCounter();
}

async function deleteLabel(i) {
  const removed = state.labels.splice(i, 1)[0];
  Object.keys(state.annotations).forEach(fname => {
    state.annotations[fname] = (state.annotations[fname] || []).filter(l => l !== removed);
  });
  await saveAllProgress();
  renderLabelList();
  renderLabelButtons();
  updateCounter();
}

function openEdit(i) {
  state.editingIdx = i;
  el.editInput.value = state.labels[i];
  openModal('modal-edit');
  setTimeout(() => { el.editInput.focus(); el.editInput.select(); }, 50);
}

async function saveEdit() {
  const newName = el.editInput.value.trim();
  const i = state.editingIdx;
  if (!newName || i === null) return;
  const oldName = state.labels[i];
  state.labels[i] = newName;
  Object.keys(state.annotations).forEach(fname => {
    state.annotations[fname] = (state.annotations[fname] || []).map(
      l => l === oldName ? newName : l
    );
  });
  await saveAllProgress();
  closeModal('modal-edit');
  renderLabelList();
  renderLabelButtons();
}

async function saveAllProgress() {
  await post(`/api/progress/${state.folder}`, {
    labels: state.labels,
    annotations: state.annotations,
  });
}

// ── Export modal ──────────────────────────────────────────────────────────────

function openFinish() {
  const total = state.images.length;
  const unlabeled = total - countLabeled();

  el.exportOk.classList.add('hidden');

  if (unlabeled > 0) {
    el.warnBox.innerHTML =
      `<strong>${unlabeled} image${unlabeled > 1 ? 's' : ''}</strong> ` +
      `not yet labeled — they will be excluded from the export.`;
    el.warnBox.classList.remove('hidden');
    el.btnGotoFirst.classList.remove('hidden');
  } else {
    el.warnBox.classList.add('hidden');
    el.btnGotoFirst.classList.add('hidden');
  }

  openModal('modal-finish');
}

async function doExport() {
  const fmt = document.querySelector('input[name="fmt"]:checked').value;
  const result = await post(`/api/export/${state.folder}`, { format: fmt });
  $('export-ok-path').textContent = result.path;
  el.exportOk.classList.remove('hidden');
}

function gotoFirstUnlabeled() {
  const idx = state.images.findIndex(
    f => !state.annotations[f] || state.annotations[f].length === 0
  );
  if (idx >= 0) {
    closeModal('modal-finish');
    showImage(idx);
  }
}

// ── Modal helpers ─────────────────────────────────────────────────────────────

function openModal(id) {
  $(id).classList.remove('hidden');
  if (id === 'modal-manage') renderLabelList();
}

function closeModal(id) {
  $(id).classList.add('hidden');
}

// ── Start ─────────────────────────────────────────────────────────────────────
init();
