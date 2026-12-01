/* ==============================
   PAGE LOADER
   ============================== */

export const loadingLines = [
  'Loading up Theme Designer Protocol...',
  'Beaming up Scotty...',
  'Painting the Panther Pink...',
  'Downloading the Internet...',
  'Glitch in the Matrix detected...',
  'Rebooting the Mainframe...',
  'Theme Designer Loaded.'
];

export function createPageLoader({ overlay, page, message, body,
  activeElement = () => null,
  now = () => performance.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout
}) {
  let run = 0;
  let focusTarget;
  const timers = new Map();

  function clearTimers() {
    for (const [timer, cancel] of timers) { clearTimer(timer); cancel?.(false); }
    timers.clear();
  }

  function pause(milliseconds) {
    return new Promise(resolve => {
      const timer = setTimer(() => { timers.delete(timer); resolve(true); }, milliseconds);
      timers.set(timer, resolve);
    });
  }

  function cover() {
    const focused = activeElement();
    if (focused && page.contains(focused)) focusTarget = focused;
    overlay.hidden = false;
    page.inert = true;
    page.setAttribute('aria-busy', 'true');
    body.classList.add('page-loading');
    message.textContent = loadingLines[0];
  }

  function show() {
    const current = ++run;
    clearTimers();
    cover();
    const started = now();
    for (let index = 1; index < loadingLines.length - 1; index++) {
      const timer = setTimer(() => {
        timers.delete(timer);
        if (current === run) message.textContent = loadingLines[index];
      }, index * 1500);
      timers.set(timer, null);
    }
    // Readiness is supplied by the caller after the actual preset requests.
    // The last line gets a full second before the page becomes interactive.
    return async function finish(failed = false) {
      if (current !== run) return;
      if (!await pause(Math.max(0, 9000 - (now() - started))) || current !== run) return;
      message.textContent = failed ? 'The editor could not load.' : loadingLines.at(-1);
      if (!await pause(1000) || current !== run) return;
      clearTimers();
      overlay.hidden = true;
      page.inert = false;
      page.setAttribute('aria-busy', 'false');
      body.classList.remove('page-loading');
      if (focusTarget?.isConnected) focusTarget.focus({ preventScroll: true });
      focusTarget = null;
    };
  }

  function suspend() {
    run++;
    clearTimers();
    // Keep the cached page covered so Back does not flash stale presets.
    cover();
  }

  return { show, suspend };
}
