const colours = {
  lime: '#d8ff45', cyan: '#62f7ff', pink: '#ff63d1', amber: '#ffc059', violet: '#b997ff', white: '#ffffff',
};
const speedNames = ['Very slow', 'Slow', 'Slow', 'Gentle', 'Medium', 'Medium', 'Brisk', 'Fast', 'Fast', 'Very fast'];
const speedFactors = [0.10, 0.16, 0.24, 0.32, 0.43, 0.56, 0.70, 0.90, 1.12, 1.40];
const storageKey = 'neon-scroll.settings';
const byId = id => document.getElementById(id);
const editor = byId('editor');
const form = byId('settings');
const message = byId('message');
const speed = byId('speed');
const launch = byId('launch');
const presenter = byId('presenter');
const stage = byId('stage');
const track = byId('track');
const signText = byId('sign-text');
const repeats = track.querySelectorAll('.repeat-text');
const controls = byId('controls');
const pause = byId('pause');

let frame, controlTimer, wakeLock;
let run = null;
let paused = false;
let gotFullscreen = false;
let offset = 0;
let spacing = 0;
let previousTime = null;
let wakeRequest = null;

function restoreSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return;
    if (typeof saved.text === 'string') message.value = saved.text.slice(0, message.maxLength);
    if (Number.isInteger(saved.speed) && saved.speed >= 1 && saved.speed <= 10) speed.value = saved.speed;
    if (Object.hasOwn(colours, saved.colour)) form.elements.colour.value = saved.colour;
  } catch {
    // The editor can run without storage.
  }
}

function renderSettings() {
  const text = message.value.replace(/\s+/gu, ' ').trim();
  const level = Number(speed.value);
  const colour = form.elements.colour.value;
  document.documentElement.style.setProperty('--sign-colour', colours[colour]);
  byId('preview-text').textContent = text || 'Your message';
  byId('count').value = message.value.length + ' / ' + message.maxLength;
  byId('speed-value').value = speedNames[level - 1];
  speed.setAttribute('aria-valuetext', 'Level ' + level + ' of 10, ' + speedNames[level - 1]);
  launch.disabled = !text;
  return {text, level};
}

function saveSettings() {
  renderSettings();
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      text: message.value, speed: Number(speed.value), colour: form.elements.colour.value,
    }));
  } catch {
    // A private session may block storage.
  }
}

async function keepScreenOn(current) {
  if (!current || wakeLock || wakeRequest || document.hidden || !navigator.wakeLock) return;
  const request = navigator.wakeLock.request('screen');
  wakeRequest = request;
  try {
    const lock = await request;
    if (run !== current || document.hidden) {
      await lock.release();
      return;
    }
    wakeLock = lock;
    lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; }, {once: true});
  } catch {
    // The operating system can decline a wake lock.
  } finally {
    if (wakeRequest === request) wakeRequest = null;
    if (run && run !== current) void keepScreenOn(run);
  }
}

function measureTrack() {
  if (!run) return;
  const gap = Math.max(stage.clientWidth * 0.83, 70);
  track.style.setProperty('--repeat-gap', gap + 'px');
  spacing = repeats[0].offsetLeft - signText.offsetLeft;
}

function scrollText(now) {
  if (!run || paused) return;
  if (previousTime !== null) {
    const seconds = Math.min((now - previousTime) / 1000, 0.05);
    const pixelsPerSecond = Math.max(16, stage.clientHeight * speedFactors[run.level - 1]);
    offset -= seconds * pixelsPerSecond;
    if (offset <= -spacing && spacing > 0) offset += Math.ceil(-offset / spacing) * spacing;
  }
  previousTime = now;
  track.style.transform = 'translate3d(' + offset + 'px, 0, 0)';
  frame = requestAnimationFrame(scrollText);
}

function showControls() {
  controls.hidden = false;
  clearTimeout(controlTimer);
  if (!paused) controlTimer = setTimeout(() => {
    if (controls.contains(document.activeElement)) return;
    controls.hidden = true;
  }, 3200);
}

function togglePaused() {
  if (!run) return;
  paused = !paused;
  pause.textContent = paused ? 'Resume' : 'Pause';
  pause.setAttribute('aria-pressed', String(paused));
  clearTimeout(controlTimer);
  cancelAnimationFrame(frame);
  if (!paused) {
    previousTime = null;
    frame = requestAnimationFrame(scrollText);
  }
  showControls();
}

async function start(event) {
  event.preventDefault();
  const current = renderSettings();
  if (!current.text || run) return;
  run = current;
  paused = false;
  gotFullscreen = false;
  pause.textContent = 'Pause';
  pause.setAttribute('aria-pressed', 'false');
  signText.textContent = current.text;
  for (const copy of repeats) copy.textContent = current.text;
  editor.inert = true;
  document.body.classList.add('presenting');
  presenter.hidden = false;
  stage.focus();
  offset = stage.clientWidth * 0.12;
  previousTime = null;
  measureTrack();
  frame = requestAnimationFrame(scrollText);
  showControls();
  void keepScreenOn(current);

  try {
    if (presenter.requestFullscreen) await presenter.requestFullscreen({navigationUI: 'hide'});
    else if (presenter.webkitRequestFullscreen) await presenter.webkitRequestFullscreen();
    if (run === current && isFullscreen()) {
      gotFullscreen = true;
      await screen.orientation?.lock?.('landscape');
      if (run !== current) unlockOrientation();
    }
  } catch {
    // The page still fills the available viewport and rotates the sign in portrait.
  }
}

function isFullscreen() {
  return (document.fullscreenElement ?? document.webkitFullscreenElement) === presenter;
}

function unlockOrientation() {
  try { screen.orientation?.unlock?.(); } catch {
    // Orientation may be controlled by the browser.
  }
}

function exit() {
  if (!run) return;
  run = null;
  gotFullscreen = false;
  clearTimeout(controlTimer);
  cancelAnimationFrame(frame);
  unlockOrientation();
  if (isFullscreen()) {
    try { Promise.resolve(document.exitFullscreen?.() ?? document.webkitExitFullscreen?.()).catch(() => {}); } catch {
      // The browser may already be leaving fullscreen.
    }
  }
  const lock = wakeLock;
  wakeLock = null;
  if (lock) void lock.release().catch(() => {});
  presenter.hidden = true;
  document.body.classList.remove('presenting');
  editor.inert = false;
  launch.focus({preventScroll: true});
}

function handleFullscreenChange() {
  if (!run) return;
  if (isFullscreen()) gotFullscreen = true;
  else if (gotFullscreen) exit();
}

form.addEventListener('input', saveSettings);
form.addEventListener('submit', start);
stage.addEventListener('click', event => { if (!controls.contains(event.target)) showControls(); });
stage.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') showControls(); });
controls.addEventListener('focusout', () => { if (run) showControls(); });
pause.addEventListener('click', () => { togglePaused(); stage.focus(); });
byId('exit').addEventListener('click', exit);
document.addEventListener('fullscreenchange', handleFullscreenChange);
document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void keepScreenOn(run); });
document.addEventListener('keydown', event => {
  if (!run) return;
  if (event.key === 'Escape') { event.preventDefault(); exit(); }
  if (event.code === 'Space' && event.target === stage) { event.preventDefault(); togglePaused(); }
  if (event.key === 'Tab' && controls.hidden) showControls();
});
new ResizeObserver(measureTrack).observe(stage);

restoreSettings();
renderSettings();
