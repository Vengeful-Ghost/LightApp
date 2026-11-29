import { Lamp, supportsBluetooth, checksum, commands, hex } from './ble.js';
import { colorName, css, fromHex, mix, toHex } from './color.js';
import { Player, fromAnimation, gradient, seconds, totalLength } from './engine.js';
import { LAMP_SCENES, PRESETS } from './presets.js';
import { store, save, uid } from './store.js';
import { ColorWheel } from './wheel.js';
import { SoundSource } from './audio.js';

const $ = (sel) => document.querySelector(sel);
const S = store.state;
const lamp = new Lamp();
const player = new Player((rgb) => output(rgb));

const QUICK = [
  ['#ff1a1a', 'Red'], ['#ff6a00', 'Orange'], ['#ffb000', 'Amber'], ['#ffe600', 'Yellow'], ['#9dff00', 'Lime'], ['#22e05a', 'Green'],
  ['#00e0b0', 'Mint'], ['#00d5ff', 'Cyan'], ['#1e6bff', 'Blue'], ['#5b3bff', 'Indigo'], ['#b026ff', 'Purple'], ['#ff2bb0', 'Pink'],
];
const STEP_COLORS = ['#000000', '#ffffff', '#ff1a1a', '#ff6a00', '#ffe600', '#22e05a', '#00d5ff', '#1e6bff', '#b026ff', '#ff2bb0'];
const SPEEDS = [0.25, 0.33, 0.5, 0.75, 1, 1.5, 2, 3, 4];
// Presets as in the official app: 1 is the coolest, 5 the warmest.
const WHITES = [
  { level: 1, name: 'White', tone: 0 },
  { level: 2, name: 'Natural', tone: 85 },
  { level: 3, name: 'Sunlight', tone: 128 },
  { level: 4, name: 'Sunset', tone: 170 },
  { level: 5, name: 'Candle', tone: 255 },
];
const toneColor = (tone) => mix([214, 228, 255], [255, 160, 70], tone / 255);
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const tick = () => navigator.vibrate?.(8);
const icon = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const label = (hexColor) => (hexColor === '#000000' ? 'Off (black)' : colorName(fromHex(hexColor)));

function fill(input) {
  const pct = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

/* ---------- Toast ---------- */
let toastTimer = 0;
function toast(text, action, onAction) {
  const box = $('#toast');
  const btn = $('#toast-action');
  $('#toast-text').textContent = text;
  btn.hidden = !action;
  btn.textContent = action ?? '';
  btn.onclick = () => {
    box.hidden = true;
    onAction();
  };
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), action ? 6000 : 3000);
}

/* ---------- Lamp output ---------- */
function paint(rgb) {
  const root = document.documentElement.style;
  root.setProperty('--glow', css(rgb));
  root.setProperty('--glow-soft', `rgb(${rgb.join(' ')} / 0.2)`);
}

function output(rgb) {
  paint(rgb);
  lamp.setRgb(rgb);
}

const sceneGlow = (n) => fromHex(LAMP_SCENES[n - 1].colors[1]);

function sendBrightness() {
  const v = S.brightness * 2.55;
  lamp.send('brightness', S.mode === 'white' ? commands.whiteBrightness(v) : commands.brightness(v));
}

function applyState() {
  if (!S.power) return;
  if (S.mode === 'white') {
    paint(toneColor(S.tone));
    lamp.send('color', S.white ? commands.whitePreset(S.white) : commands.whiteTone(S.tone));
  } else if (S.mode === 'scene') {
    paint(sceneGlow(S.scene));
    lamp.send('color', commands.scene(S.scene));
  } else {
    output(S.rgb);
  }
  sendBrightness();
}

function whiteName() {
  if (S.white) return `${WHITES[S.white - 1].name} white`;
  return S.tone < 64 ? 'Cool white' : S.tone > 190 ? 'Warm white' : 'Soft white';
}

function renderHeader() {
  $('#lamp').classList.toggle('off', !S.power);
  $('#lamp').style.setProperty('--lamp-level', 0.35 + S.brightness / 154);
  $('#power').setAttribute('aria-pressed', S.power);
  let title, sub;
  if (!S.power) {
    title = 'Off';
    sub = 'Tap the power button to turn on';
  } else if (player.playing) {
    title = player.source.name;
    sub = player.source.id === 'music' ? 'Listening to music' : `Effect · ${player.speed}× speed`;
  } else if (S.mode === 'scene') {
    title = LAMP_SCENES[S.scene - 1].name;
    sub = 'Built-in light effect';
  } else if (S.mode === 'white') {
    title = whiteName();
    sub = `${S.brightness}% brightness`;
  } else {
    title = colorName(S.rgb);
    sub = `${S.brightness}% brightness`;
  }
  $('#now-title').textContent = title;
  $('#now-sub').textContent = sub;
  syncScenes();
}

function setPower(on) {
  S.power = on;
  lamp.setPower(on);
  if (on) applyState();
  else player.stop();
  renderHeader();
  save();
}

$('#power').addEventListener('click', () => {
  tick();
  setPower(!S.power);
});

/* ---------- Tabs ---------- */
const TABS = ['color', 'effects', 'studio', 'device'];

function showTab(name) {
  if (!TABS.includes(name)) name = 'color';
  for (const t of TABS) {
    const active = t === name;
    $(`#tab-${t}`).setAttribute('aria-selected', active);
    $(`#tab-${t}`).tabIndex = active ? 0 : -1;
    $(`#view-${t}`).hidden = !active;
  }
  window.scrollTo({ top: 0 });
}

const go = (name) => {
  if (location.hash === `#${name}`) showTab(name);
  else location.hash = name;
};

window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
$('.tabs').addEventListener('keydown', (e) => {
  const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!dir) return;
  const i = (TABS.indexOf(location.hash.slice(1) || 'color') + dir + TABS.length) % TABS.length;
  go(TABS[i]);
  $(`#tab-${TABS[i]}`).focus();
});

/* ---------- Color tab ---------- */
const wheel = new ColorWheel($('#wheel'), 'Light color');

function pickColor(rgb) {
  player.stop();
  if (!S.power) setPower(true);
  S.mode = 'color';
  S.rgb = rgb;
  output(rgb);
  renderMode();
  renderSwatches();
  renderHeader();
  save();
}

wheel.addEventListener('input', () => pickColor(wheel.rgb));

function swatch(hexColor, pressed, name = label(hexColor)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.style.background = hexColor;
  b.setAttribute('aria-label', name);
  b.setAttribute('aria-pressed', pressed);
  return b;
}

let favEditing = false;

function renderSwatches() {
  const current = toHex(S.rgb);
  const isColor = S.mode === 'color' && !player.playing;
  const quick = $('#quick');
  quick.replaceChildren(...QUICK.map(([h, name]) => {
    const b = swatch(h, isColor && h === current, name);
    b.onclick = () => {
      tick();
      wheel.set(fromHex(h));
      pickColor(fromHex(h));
    };
    return b;
  }));

  const favs = $('#favorites');
  const items = store.favorites.map((h, i) => {
    const b = swatch(h, !favEditing && isColor && h === current);
    if (favEditing) {
      b.setAttribute('aria-label', `Remove ${label(h)}`);
      b.removeAttribute('aria-pressed');
      b.insertAdjacentHTML('beforeend', `<span class="remove">${icon('x')}</span>`);
      b.onclick = () => removeFavorite(i);
    } else {
      b.onclick = () => {
        tick();
        wheel.set(fromHex(h));
        pickColor(fromHex(h));
      };
    }
    return b;
  });
  if (!favEditing && store.favorites.length < 24) {
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'swatch add';
    add.innerHTML = icon('plus');
    add.setAttribute('aria-label', 'Save current color to favorites');
    add.onclick = addFavorite;
    items.push(add);
  }
  if (!store.favorites.length) {
    const hint = document.createElement('span');
    hint.className = 'empty-hint';
    hint.textContent = 'Save colors you love here';
    items.push(hint);
  }
  favs.replaceChildren(...items);
  $('#fav-edit').hidden = !store.favorites.length;
  $('#fav-edit').textContent = favEditing ? 'Done' : 'Edit';
}

function addFavorite() {
  const h = toHex(S.rgb);
  if (store.favorites.includes(h)) {
    toast('That color is already a favorite');
    return;
  }
  tick();
  store.favorites.push(h);
  save();
  renderSwatches();
  toast(`${colorName(S.rgb)} saved to favorites`);
}

function removeFavorite(i) {
  const [removed] = store.favorites.splice(i, 1);
  if (!store.favorites.length) favEditing = false;
  save();
  renderSwatches();
  toast('Favorite removed', 'Undo', () => {
    store.favorites.splice(i, 0, removed);
    save();
    renderSwatches();
  });
}

$('#fav-edit').addEventListener('click', () => {
  favEditing = !favEditing;
  renderSwatches();
});

function renderMode() {
  const white = S.mode === 'white';
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', b.dataset.mode === S.mode));
  $('#mode-color').hidden = white;
  $('#mode-white').hidden = !white;
  document.querySelectorAll('.white').forEach((b) => b.setAttribute('aria-checked', white && +b.dataset.level === S.white));
  tone.value = S.tone;
  fill(tone);
}

document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  player.stop();
  S.mode = b.dataset.mode;
  if (!S.power) setPower(true);
  else applyState();
  renderMode();
  renderSwatches();
  renderHeader();
  save();
}));

$('#whites').replaceChildren(...WHITES.map((w) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'white';
  b.dataset.level = w.level;
  b.setAttribute('role', 'radio');
  b.innerHTML = `<i style="background:${css(toneColor(w.tone))};color:${css(toneColor(w.tone))}" aria-hidden="true"></i>${w.name}`;
  b.onclick = () => {
    tick();
    player.stop();
    S.mode = 'white';
    S.white = w.level;
    S.tone = w.tone;
    if (!S.power) setPower(true);
    else applyState();
    renderMode();
    renderHeader();
    save();
  };
  return b;
}));

const tone = $('#tone');
tone.addEventListener('input', () => {
  player.stop();
  S.mode = 'white';
  S.white = 0;
  S.tone = +tone.value;
  if (!S.power) setPower(true);
  paint(toneColor(S.tone));
  lamp.send('color', commands.whiteTone(S.tone));
  renderMode();
  renderHeader();
  save();
});

const bright = $('#brightness');
bright.addEventListener('input', () => {
  S.brightness = +bright.value;
  $('#brightness-out').textContent = `${S.brightness}%`;
  fill(bright);
  if (S.power) sendBrightness();
  renderHeader();
  save();
});

/* ---------- Effects tab ---------- */
$('#scenes').replaceChildren(...LAMP_SCENES.map((scene, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'scene';
  b.innerHTML = `<i style="background:linear-gradient(135deg, ${scene.colors.join(', ')})" aria-hidden="true"></i>${esc(scene.name)}`;
  b.onclick = () => {
    tick();
    player.stop();
    S.mode = 'scene';
    S.scene = i + 1;
    if (!S.power) setPower(true);
    else applyState();
    renderMode();
    renderSwatches();
    renderHeader();
    save();
  };
  return b;
}));

function syncScenes() {
  const active = S.power && S.mode === 'scene' && !player.playing ? S.scene : 0;
  [...$('#scenes').children].forEach((b, i) => b.setAttribute('aria-pressed', i + 1 === active));
}

function effectCard(anim, mine) {
  const el = document.createElement('article');
  el.className = 'fx';
  el.dataset.id = anim.id;
  const length = totalLength(anim);
  el.innerHTML = `
    <button type="button" class="fx-play" aria-label="Play ${esc(anim.name)}">
      <span class="fx-swatch" style="background-image:${gradient(anim)}">${icon('play')}</span>
      <span class="fx-name">${esc(anim.name)}</span>
      <span class="fx-meta">${anim.steps.length} colors · ${seconds(length)}${anim.loop ? ' loop' : ''}</span>
    </button>
    <div class="fx-tools">
      ${mine
        ? `<button type="button" class="icon-btn" data-act="edit" aria-label="Edit ${esc(anim.name)}">${icon('pencil')}</button>
           <button type="button" class="icon-btn danger" data-act="delete" aria-label="Delete ${esc(anim.name)}">${icon('trash')}</button>`
        : `<button type="button" class="icon-btn" data-act="copy" aria-label="Customize ${esc(anim.name)} in Studio">${icon('pencil')}</button>`}
    </div>`;
  el.querySelector('.fx-play').onclick = () => {
    tick();
    if (player.source?.id === anim.id) player.stop();
    else playAnimation(anim);
  };
  el.querySelector('[data-act]').onclick = () => openInStudio(anim, !mine);
  el.querySelector('[data-act="delete"]')?.addEventListener('click', () => deleteAnimation(anim.id));
  return el;
}

function renderEffects() {
  $('#presets').replaceChildren(...PRESETS.map((a) => effectCard(a, false)));
  const mine = $('#mine');
  if (store.animations.length) {
    mine.replaceChildren(...store.animations.map((a) => effectCard(a, true)));
  } else {
    mine.innerHTML = `<div class="empty"><span>Your animations will appear here.</span>
      <button type="button" class="btn btn-ghost btn-sm" data-new>${icon('plus')}Create your first one</button></div>`;
  }
  mine.querySelectorAll('[data-new]').forEach(bindNew);
  renderPlaying();
}

function playAnimation(anim) {
  if (!S.power) setPower(true);
  player.play(fromAnimation(anim));
}

function deleteAnimation(id) {
  const i = store.animations.findIndex((a) => a.id === id);
  const [removed] = store.animations.splice(i, 1);
  if (player.source?.id === id) player.stop();
  save();
  renderEffects();
  toast(`"${removed.name}" deleted`, 'Undo', () => {
    store.animations.splice(i, 0, removed);
    save();
    renderEffects();
  });
}

function renderPlaying() {
  const src = player.source;
  const playing = $('#playing');
  playing.hidden = !src;
  document.querySelectorAll('.fx').forEach((el) => {
    const on = el.dataset.id === src?.id;
    el.classList.toggle('is-playing', on);
    const name = el.querySelector('.fx-name').textContent;
    el.querySelector('.fx-play').setAttribute('aria-label', `${on ? 'Stop' : 'Play'} ${name}`);
    el.querySelector('.fx-swatch use').setAttribute('href', on ? '#i-stop' : '#i-play');
  });
  const music = src?.id === 'music';
  $('#music-btn').classList.toggle('is-on', music);
  $('#music-btn span').textContent = music ? 'Stop music sync' : 'Start music sync';
  $('#music-btn use').setAttribute('href', music ? '#i-stop' : '#i-mic');
  if (!src) return;
  $('#playing-name').textContent = src.name;
  const anim = [...PRESETS, ...store.animations, draft].find((a) => a.id === src.id);
  $('#playing-bar').style.background = anim ? gradient(anim) : 'linear-gradient(90deg,#ff1a1a,#ffe600,#22e05a,#00d5ff,#b026ff)';
  $('#speed-row').hidden = music;
  $('#speed').hidden = music;
}

$('#playing-stop').addEventListener('click', () => player.stop());

const speed = $('#speed');
speed.value = SPEEDS.includes(store.settings.speed) ? SPEEDS.indexOf(store.settings.speed) : 4;
player.speed = SPEEDS[speed.value];
speed.addEventListener('input', () => {
  store.settings.speed = SPEEDS[speed.value];
  player.setSpeed(store.settings.speed);
  $('#speed-out').textContent = `${store.settings.speed}×`;
  fill(speed);
  save();
});

document.querySelectorAll('[data-music]').forEach((b) => b.addEventListener('click', () => {
  store.settings.musicStyle = b.dataset.music;
  document.querySelectorAll('[data-music]').forEach((x) => x.setAttribute('aria-checked', x === b));
  save();
}));

const sens = $('#sensitivity');
sens.addEventListener('input', () => {
  store.settings.sensitivity = +sens.value;
  $('#sensitivity-out').textContent = sens.value;
  fill(sens);
  save();
});

$('#music-btn').addEventListener('click', async () => {
  if (player.source?.id === 'music') {
    player.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    toast('This browser has no microphone access');
    return;
  }
  const sound = new SoundSource(() => ({
    style: store.settings.musicStyle,
    sensitivity: store.settings.sensitivity,
    base: S.rgb,
  }));
  try {
    await sound.start();
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? 'Microphone blocked. Allow it in your browser settings.' : 'Could not start the microphone');
    return;
  }
  if (!S.power) setPower(true);
  player.play({ id: 'music', name: 'Music sync', loop: true, length: () => 1, colorAt: () => sound.colorAt(), stop: () => sound.stop() });
});

/* ---------- Studio ---------- */
const MAX_MS = 300000;
const toMs = (p) => {
  const ms = (p / 100) ** 3 * MAX_MS;
  return ms < 10000 ? Math.round(ms / 50) * 50 : Math.round(ms / 1000) * 1000;
};
const toPos = (ms) => Math.cbrt(ms / MAX_MS) * 100;
const clone = (a) => structuredClone(a);

const newDraft = () => ({
  id: uid(),
  name: '',
  loop: true,
  steps: [
    { color: [255, 30, 90], fade: 600, hold: 400 },
    { color: [40, 90, 255], fade: 600, hold: 400 },
  ],
});

store.draft ??= { anim: newDraft(), saved: '' };
let draft = store.draft.anim;
let sel = 0;
const stepWheel = new ColorWheel($('#step-wheel'), 'Step color');

const isDirty = () => JSON.stringify(draft) !== store.draft.saved;

function draftChanged() {
  store.draft.anim = draft;
  save();
  renderStudio();
}

function showStep() {
  if (player.source?.id === 'draft') return;
  wheel.set(draft.steps[sel].color);
  pickColor([...draft.steps[sel].color]);
}

function renderStudio() {
  const step = draft.steps[sel];
  const n = draft.steps.length;
  const length = totalLength(draft);
  const nameInput = $('#anim-name');
  if (document.activeElement !== nameInput) nameInput.value = draft.name;
  $('#anim-loop').checked = draft.loop;
  $('#timeline').style.background = gradient(draft);
  $('#timeline').setAttribute('aria-label', `Timeline: ${n} colors, ${seconds(length)}`);
  $('#anim-length').textContent = `${seconds(length)} total`;

  const strip = $('#steps');
  const buttons = draft.steps.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'step';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', i === sel);
    b.tabIndex = i === sel ? 0 : -1;
    b.setAttribute('aria-label', `Step ${i + 1}: ${label(toHex(s.color))}, fade ${seconds(s.fade)}, hold ${seconds(s.hold)}`);
    b.innerHTML = `<i style="background:${css(s.color)}"></i>${seconds(s.fade + s.hold)}`;
    b.onclick = () => selectStep(i);
    return b;
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'step add';
  add.innerHTML = `${icon('plus')}Add`;
  add.setAttribute('aria-label', 'Add a color step');
  add.onclick = addStep;
  strip.replaceChildren(...buttons, add);

  $('#step-title').textContent = `Step ${sel + 1} of ${n}`;
  stepWheel.set(step.color);
  $('#step-hex').value = toHex(step.color);
  const current = toHex(step.color);
  $('#step-swatches').replaceChildren(...STEP_COLORS.map((h) => {
    const b = swatch(h, h === current);
    b.onclick = () => setStepColor(fromHex(h));
    return b;
  }));
  for (const key of ['fade', 'hold']) {
    const input = $(`#step-${key}`);
    if (document.activeElement !== input) input.value = toPos(step[key]);
    fill(input);
    $(`#step-${key}-out`).textContent = seconds(step[key]);
  }
  $('#step-left').disabled = sel === 0;
  $('#step-right').disabled = sel === n - 1;
  $('#step-del').disabled = n === 1;

  const dirty = isDirty();
  const exists = store.animations.some((a) => a.id === draft.id);
  $('#studio-save span').textContent = !dirty && exists ? 'Saved' : 'Save';
  $('#studio-save').disabled = !dirty && exists;
}

function selectStep(i, focus = false) {
  sel = i;
  renderStudio();
  showStep();
  const btn = $('#steps').children[i];
  btn.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  if (focus) btn.focus();
}

$('#steps').addEventListener('keydown', (e) => {
  const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!dir || !e.target.matches('[role="option"]')) return;
  e.preventDefault();
  selectStep(Math.max(0, Math.min(draft.steps.length - 1, sel + dir)), true);
});

function setStepColor(rgb) {
  draft.steps[sel].color = rgb;
  draftChanged();
  showStep();
}

stepWheel.addEventListener('input', () => {
  draft.steps[sel].color = stepWheel.rgb;
  store.draft.anim = draft;
  save();
  $('#steps').children[sel].querySelector('i').style.background = css(stepWheel.rgb);
  $('#timeline').style.background = gradient(draft);
  showStep();
});
stepWheel.addEventListener('change', () => renderStudio());
$('#step-hex').addEventListener('input', (e) => setStepColor(fromHex(e.target.value)));

for (const key of ['fade', 'hold']) {
  $(`#step-${key}`).addEventListener('input', (e) => {
    draft.steps[sel][key] = toMs(+e.target.value);
    draftChanged();
  });
}

function addStep() {
  tick();
  const base = draft.steps[sel];
  const [r, g, b] = base.color;
  draft.steps.splice(sel + 1, 0, { color: [b, r, g], fade: base.fade, hold: base.hold });
  selectStep(sel + 1);
  draftChanged();
}

$('#step-dup').addEventListener('click', () => {
  draft.steps.splice(sel + 1, 0, clone(draft.steps[sel]));
  selectStep(sel + 1);
  draftChanged();
  toast('Step duplicated');
});

function moveStep(dir) {
  const [s] = draft.steps.splice(sel, 1);
  sel += dir;
  draft.steps.splice(sel, 0, s);
  draftChanged();
}
$('#step-left').addEventListener('click', () => moveStep(-1));
$('#step-right').addEventListener('click', () => moveStep(1));

$('#step-del').addEventListener('click', () => {
  const at = sel;
  const [removed] = draft.steps.splice(at, 1);
  sel = Math.min(at, draft.steps.length - 1);
  draftChanged();
  toast(`Step ${at + 1} deleted`, 'Undo', () => {
    draft.steps.splice(at, 0, removed);
    sel = at;
    draftChanged();
  });
});

$('#anim-name').addEventListener('input', (e) => {
  draft.name = e.target.value;
  draftChanged();
});
$('#anim-loop').addEventListener('change', (e) => {
  draft.loop = e.target.checked;
  draftChanged();
});

$('#timeline').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  let t = ((e.clientX - r.left) / r.width) * totalLength(draft);
  const i = draft.steps.findIndex((s) => (t -= s.fade + s.hold) < 0);
  selectStep(i < 0 ? draft.steps.length - 1 : i);
});

$('#studio-play').addEventListener('click', () => {
  tick();
  if (player.source?.id === 'draft') {
    player.stop();
    showStep();
    return;
  }
  if (!S.power) setPower(true);
  player.play({ ...fromAnimation(draft), id: 'draft', name: draft.name || 'Preview' });
});

$('#studio-save').addEventListener('click', () => {
  if (!draft.name.trim()) draft.name = `My animation ${store.animations.length + 1}`;
  draft.name = draft.name.trim();
  const saved = clone(draft);
  const i = store.animations.findIndex((a) => a.id === draft.id);
  if (i >= 0) store.animations[i] = saved;
  else store.animations.unshift(saved);
  store.draft.saved = JSON.stringify(draft);
  draftChanged();
  renderEffects();
  toast(`"${draft.name}" saved to Effects`, 'Play it', () => playAnimation(saved));
});

function loadDraft(anim, saved) {
  const previous = { anim: draft, saved: store.draft.saved };
  const wasDirty = isDirty();
  if (player.source?.id === 'draft') player.stop();
  draft = anim;
  store.draft = { anim, saved };
  sel = 0;
  draftChanged();
  if (wasDirty) {
    toast('Unsaved changes put aside', 'Undo', () => {
      draft = previous.anim;
      store.draft = previous;
      sel = 0;
      draftChanged();
    });
  }
}

function openInStudio(anim, asCopy) {
  const copy = clone(anim);
  if (asCopy) {
    copy.id = uid();
    copy.name = `${anim.name} (mine)`;
  }
  loadDraft(copy, asCopy ? '' : JSON.stringify(copy));
  go('studio');
}

function bindNew(btn) {
  btn.addEventListener('click', () => {
    loadDraft(newDraft(), '');
    go('studio');
    $('#anim-name').focus();
  });
}
document.querySelectorAll('[data-new]').forEach(bindNew);
bindNew($('#studio-new'));

const sheet = $('#open-sheet');
function pickItem(anim, onPick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pick';
  b.innerHTML = `<i style="background:${gradient(anim)}" aria-hidden="true"></i><span>${esc(anim.name)}</span>`;
  b.onclick = () => {
    sheet.close();
    onPick();
  };
  return b;
}
$('#studio-open').addEventListener('click', () => {
  const mine = store.animations.map((a) => pickItem(a, () => openInStudio(a, false)));
  if (!mine.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Nothing saved yet.';
    mine.push(p);
  }
  $('#open-mine').replaceChildren(...mine);
  $('#open-presets').replaceChildren(...PRESETS.map((a) => pickItem(a, () => openInStudio(a, true))));
  sheet.showModal();
});
sheet.addEventListener('click', (e) => {
  if (e.target === sheet || e.target.closest('[data-close]')) sheet.close();
});

/* ---------- Player events ---------- */
player.addEventListener('change', () => {
  renderPlaying();
  renderHeader();
  renderSwatches();
  const previewing = player.source?.id === 'draft';
  $('#timeline').classList.toggle('is-playing', previewing);
  $('#studio-play span').textContent = previewing ? 'Stop' : 'Preview';
  $('#studio-play use').setAttribute('href', previewing ? '#i-stop' : '#i-play');
  if (!player.playing && S.power) applyState();
});

// One-shot animations (like Sunrise) leave the light on their last color.
player.addEventListener('finish', (e) => {
  S.mode = 'color';
  S.rgb = e.detail;
  wheel.set(S.rgb);
  renderMode();
  save();
});

player.addEventListener('tick', (e) => {
  if (player.source?.id !== 'draft') return;
  const total = totalLength(draft) || 1;
  const t = draft.loop ? e.detail % total : Math.min(e.detail, total);
  $('#playhead').style.left = `${(t / total) * 100}%`;
});

/* ---------- Device tab ---------- */
const STATE_TEXT = { idle: 'Not connected', connecting: 'Connecting…', reconnecting: 'Reconnecting…', connected: 'Connected' };

function renderConnection() {
  const state = supportsBluetooth() ? lamp.state : 'preview';
  const conn = $('#conn');
  conn.dataset.state = state;
  $('#conn-text').textContent = state === 'preview' ? 'Preview mode' : state === 'connected' ? lamp.name : STATE_TEXT[state];
  conn.setAttribute('aria-label', `Connection: ${$('#conn-text').textContent}. Open light settings`);
  const btn = $('#connect-btn');
  btn.textContent = lamp.connected ? 'Disconnect' : state === 'idle' || state === 'preview' ? 'Connect to light' : STATE_TEXT[state];
  btn.className = `btn btn-block ${lamp.connected ? 'btn-ghost' : 'btn-primary'}`;
  btn.disabled = state === 'preview' || state === 'connecting' || state === 'reconnecting';
  $('#connect-all').hidden = lamp.connected || state === 'preview';
  $('#device-name').textContent = lamp.connected ? lamp.name : 'No light connected';
  $('#device-help').textContent = lamp.connected
    ? 'Connected. Everything you change is sent to the light instantly.'
    : 'Turn the light on, close the iLink app (only one app can connect), then tap Connect.';
}

async function connect(showAll) {
  try {
    if (await lamp.connect(showAll)) {
      toast(`Connected to ${lamp.name}`);
      tick();
    }
  } catch (e) {
    toast(e.message || "Couldn't connect. Make sure the light is on and nearby.");
  }
}

lamp.addEventListener('state', () => {
  renderConnection();
  if (!lamp.connected) return;
  if (S.power) applyState();
  // Timers on the light need its clock set, like the official app does on connect.
  lamp.send('clock', commands.clock(new Date()));
  lamp.query(commands.timerStatus());
});

const hm = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

lamp.addEventListener('reply', ({ detail: { id, bytes } }) => {
  if (id === 0x0815 && bytes[2] >= 7) {
    S.power = bytes[11] === 1;
    S.brightness = Math.max(1, Math.round(bytes[10] / 2.55));
    if (!S.power) player.stop();
    renderBrightness();
    renderHeader();
    save();
  } else if (id === 0x0523 && bytes[2] >= 5) {
    store.settings.timer = { on: bytes[5] === 1, onAt: hm(bytes[6], bytes[7]), offAt: hm(bytes[8], bytes[9]) };
    renderTimer();
    save();
  }
});

/* ---------- Speaker & schedule ---------- */
const EQS = [['Normal', 0], ['Pop', 2], ['Classical', 1], ['Jazz', 4], ['Bass', 3]];

$('#speaker-mode').addEventListener('click', () => {
  if (!lamp.connected) {
    toast('Connect to the light first');
    return;
  }
  lamp.send('speaker', commands.speakerMode());
  toast('Speaker on. Now pick the light in your Bluetooth settings.');
});

const volume = $('#volume');
volume.addEventListener('input', () => {
  store.settings.volume = +volume.value;
  $('#volume-out').textContent = volume.value;
  fill(volume);
  lamp.send('volume', commands.volume(store.settings.volume));
  save();
});

$('#eq').replaceChildren(...EQS.map(([name, value]) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('role', 'radio');
  b.dataset.eq = value;
  b.textContent = name;
  b.onclick = () => {
    store.settings.eq = value;
    lamp.send('eq', commands.eq(value));
    renderEq();
    save();
  };
  return b;
}));

function renderEq() {
  document.querySelectorAll('[data-eq]').forEach((b) => b.setAttribute('aria-checked', +b.dataset.eq === store.settings.eq));
}

function renderTimer() {
  const t = store.settings.timer;
  $('#timer-on').checked = t.on;
  $('#on-at').value = t.onAt;
  $('#off-at').value = t.offAt;
  $('#timer-times').hidden = !t.on;
}

function saveTimer() {
  const t = store.settings.timer;
  t.on = $('#timer-on').checked;
  t.onAt = $('#on-at').value || t.onAt;
  t.offAt = $('#off-at').value || t.offAt;
  renderTimer();
  save();
  if (!lamp.connected) {
    toast('Saved here. Connect to the light to send it.');
    return;
  }
  const [onH, onM] = t.onAt.split(':').map(Number);
  const [offH, offM] = t.offAt.split(':').map(Number);
  lamp.send('clock', commands.clock(new Date()));
  lamp.send('on-at', commands.lightOnAt(onH, onM));
  lamp.send('off-at', commands.lightOffAt(offH, offM));
  lamp.send('timer', commands.lightTimer(t.on));
  toast(t.on ? `Light turns on at ${t.onAt} and off at ${t.offAt}` : 'Schedule turned off');
}

['#timer-on', '#on-at', '#off-at'].forEach((sel) => $(sel).addEventListener('change', saveTimer));

$('#conn').addEventListener('click', () => go('device'));
$('#connect-btn').addEventListener('click', () => (lamp.connected ? lamp.disconnect() : connect(false)));
$('#connect-all').addEventListener('click', () => connect(true));

if (!supportsBluetooth()) {
  $('#no-ble').hidden = false;
  $('#no-ble-text').textContent = !isSecureContext
    ? 'Bluetooth only works on secure pages. Open this app from its https:// address (or localhost).'
    : isIOS
      ? 'Apple blocks Bluetooth in Safari and Chrome on iPhone. Install the free "Bluefy" browser from the App Store and open this page in it. Until then everything works here in preview mode.'
      : 'Use Chrome or Edge on Android, Windows or Mac. Until then everything works here in preview mode.';
}

const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
$('#install-card').hidden = standalone;
if (isIOS) $('#install-text').textContent = 'In Safari, tap the Share button, then "Add to Home Screen".';
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('#install-btn').hidden = false;
});
$('#install-btn').addEventListener('click', async () => {
  installPrompt?.prompt();
  await installPrompt?.userChoice;
  installPrompt = null;
  $('#install-btn').hidden = true;
});

$('#raw-send').addEventListener('click', () => {
  const parts = $('#raw').value.trim().split(/[\s,]+/).filter(Boolean);
  if (!parts.length || parts.some((p) => !/^(0x)?[0-9a-f]{1,2}$/i.test(p))) {
    toast('Use hex bytes like: 55 AA 01 08 05 01');
    return;
  }
  if (!lamp.connected) {
    toast('Connect to the light first');
    return;
  }
  const bytes = parts.map((p) => parseInt(p.replace(/^0x/i, ''), 16));
  lamp.sendRaw(Uint8Array.from([...bytes, checksum(bytes)]));
});

lamp.addEventListener('log', () => {
  $('#log').replaceChildren(...lamp.log.map((l) => {
    const li = document.createElement('li');
    li.className = l.dir;
    li.textContent = `${l.time.toLocaleTimeString()} ${l.dir.toUpperCase()} ${l.text}`;
    return li;
  }));
});

$('#reset').addEventListener('click', () => {
  if (!confirm('Erase favorites, saved animations and settings on this device?')) return;
  localStorage.clear();
  location.reload();
});

/* ---------- Start ---------- */
function renderBrightness() {
  bright.value = S.brightness;
  $('#brightness-out').textContent = `${S.brightness}%`;
  fill(bright);
}

wheel.set(S.rgb);
renderBrightness();
$('#speed-out').textContent = `${SPEEDS[speed.value]}×`;
sens.value = store.settings.sensitivity;
$('#sensitivity-out').textContent = sens.value;
volume.value = store.settings.volume;
$('#volume-out').textContent = volume.value;
document.querySelectorAll('[data-music]').forEach((b) => b.setAttribute('aria-checked', b.dataset.music === store.settings.musicStyle));
[speed, sens, volume].forEach(fill);
paint(S.mode === 'white' ? toneColor(S.tone) : S.mode === 'scene' ? sceneGlow(S.scene) : S.rgb);
renderMode();
renderEq();
renderTimer();
renderSwatches();
renderEffects();
renderStudio();
renderHeader();
renderConnection();
showTab(location.hash.slice(1));

if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');

// Exposed for console testing: lamp.sendRaw(...), hex(...)
Object.assign(window, { lamp, hex });
