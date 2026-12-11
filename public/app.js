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
const controls = byId('controls');
const pause = byId('pause');

let animation, controlTimer, wakeLock;
let run = null;
let paused = false;
let gotFullscreen = false;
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
  const gap = parseFloat(getComputedStyle(track).columnGap);
  const textWidth = parseFloat(getComputedStyle(signText).width);
  const spacing = textWidth + gap;
  const pixelsPerSecond = Math.max(16, stage.clientHeight * speedFactors[run.level - 1]);

  // Keep a spare copy beyond the viewport when the first copy scrolls away.
  const copies = Math.ceil(stage.clientWidth / spacing) + 2;
  while (track.children.length > copies) track.lastElementChild.remove();
  while (track.children.length < copies) {
    const copy = document.createElement('span');
    copy.dir = 'auto';
    copy.setAttribute('aria-hidden', 'true');
    track.append(copy);
  }
  for (const copy of track.children) {
    if (copy.textContent !== run.text) copy.textContent = run.text;
  }
  const progress = animation?.effect.getComputedTiming().progress ?? 0;
  animation?.cancel();
  const duration = 1000 * spacing / pixelsPerSecond;
  animation = track.animate([
    {transform: 'translate3d(0, 0, 0)'},
    {transform: 'translate3d(' + -spacing + 'px, 0, 0)'},
  ], {duration, iterations: Infinity});
  animation.currentTime = duration * progress;
  if (paused) animation.pause();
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
  if (paused) animation?.pause();
  else animation?.play();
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
  editor.inert = true;
  document.body.classList.add('presenting');
  presenter.hidden = false;
  stage.focus();
  measureTrack();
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
  animation?.cancel();
  animation = null;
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
