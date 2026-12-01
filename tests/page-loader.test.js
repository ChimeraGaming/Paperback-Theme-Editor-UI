import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageLoader, loadingLines } from '../src/page-loader.js';

/* ==============================
   LOADING SCREEN
   ============================== */

function fixture() {
  let time = 0;
  let nextId = 0;
  const timers = new Map();
  const classes = new Set();
  const attributes = new Map();
  const input = { value: '#12', isConnected: true, focusCalls: 0,
    focus() { this.focusCalls++; } };
  const overlay = { hidden: true, setAttribute() {}, removeAttribute() {} };
  const page = { inert: false, contains: element => element === input,
    setAttribute: (key, value) => attributes.set(key, String(value)),
    removeAttribute: key => attributes.delete(key), getAttribute: key => attributes.get(key) ?? null };
  const message = { textContent: '' };
  const body = { classList: { add: name => classes.add(name), remove: name => classes.delete(name),
    contains: name => classes.has(name) } };
  const loader = createPageLoader({ overlay, page, message, body, activeElement: () => input,
    now: () => time,
    setTimer: (callback, delay = 0) => {
      const id = ++nextId;
      timers.set(id, { callback, due: time + delay });
      return id;
    },
    clearTimer: id => timers.delete(id)
  });
  async function flush() { for (let index = 0; index < 4; index++) await Promise.resolve(); }
  async function advance(milliseconds) {
    const target = time + milliseconds;
    await flush();
    while (true) {
      const next = [...timers.entries()].filter(([, timer]) => timer.due <= target)
        .sort((left, right) => left[1].due - right[1].due || left[0] - right[0])[0];
      if (!next) break;
      time = next[1].due;
      timers.delete(next[0]);
      next[1].callback();
      await flush();
    }
    time = target;
    await flush();
  }
  return { loader, overlay, page, message, body, input, advance };
}

function assertCovered(view) {
  assert.equal(view.overlay.hidden, false);
  assert.equal(view.page.inert, true);
  assert.equal(view.page.getAttribute('aria-busy'), 'true');
  assert.equal(view.body.classList.contains('page-loading'), true);
}
function assertRevealed(view) {
  assert.equal(view.overlay.hidden, true);
  assert.equal(view.page.inert, false);
  assert.notEqual(view.page.getAttribute('aria-busy'), 'true');
  assert.equal(view.body.classList.contains('page-loading'), false);
}

test('the paced messages keep a ready page covered for ten seconds', { timeout: 1000 }, async () => {
  assert.equal(loadingLines.length, 7);
  assert.ok(loadingLines.every(line => typeof line === 'string' && line.length));
  const view = fixture();
  const finish = view.loader.show();
  assertCovered(view);
  const completion = finish();
  await view.advance(0);
  assert.equal(view.message.textContent, loadingLines[0]);
  for (let line = 1; line < 6; line++) {
    await view.advance(1499);
    assert.equal(view.message.textContent, loadingLines[line - 1]);
    assertCovered(view);
    await view.advance(1);
    assert.equal(view.message.textContent, loadingLines[line]);
  }
  await view.advance(1499);
  assertCovered(view);
  assert.equal(view.message.textContent, loadingLines[5]);
  await view.advance(1);
  assert.equal(view.message.textContent, loadingLines[6]);
  await view.advance(999);
  assertCovered(view);
  await view.advance(1);
  await completion;
  assertRevealed(view);
});

test('actual readiness still gates a slow page after the minimum time', { timeout: 1000 }, async () => {
  const view = fixture();
  const finish = view.loader.show();
  await view.advance(15000);
  assertCovered(view);
  assert.equal(view.message.textContent, loadingLines[5]);
  const completion = finish();
  await view.advance(0);
  assert.equal(view.message.textContent, loadingLines[6]);
  await view.advance(999);
  assertCovered(view);
  await view.advance(1);
  await completion;
  assertRevealed(view);
});

test('failed loading exits after displaying an honest failure message', { timeout: 1000 }, async () => {
  const view = fixture();
  const completion = view.loader.show()(true);
  await view.advance(9000);
  assert.equal(view.message.textContent, 'The editor could not load.');
  assertCovered(view);
  await view.advance(1000);
  await completion;
  assertRevealed(view);
});

test('suspending settles the old run and stale completion cannot uncover a new run', { timeout: 1000 }, async () => {
  const view = fixture();
  const oldFinish = view.loader.show();
  const oldCompletion = oldFinish();
  await view.advance(2500);
  view.loader.suspend();
  await oldCompletion;
  assertCovered(view);
  const finish = view.loader.show();
  const lateOldCompletion = oldFinish();
  await view.advance(0);
  assertCovered(view);
  assert.equal(view.message.textContent, loadingLines[0]);
  await view.advance(6500);
  assertCovered(view);
  const completion = finish();
  await view.advance(2500);
  assert.equal(view.message.textContent, loadingLines[6]);
  assertCovered(view);
  await view.advance(1000);
  await Promise.all([oldCompletion, lateOldCompletion, completion]);
  assertRevealed(view);
});

test('revealing the page restores connected input focus without changing its value', { timeout: 1000 }, async () => {
  const view = fixture();
  const completion = view.loader.show()();
  assert.equal(view.input.focusCalls, 0);
  await view.advance(10000);
  await completion;
  assert.equal(view.input.value, '#12');
  assert.equal(view.input.focusCalls, 1);
});

test('a disconnected input does not receive focus after loading', { timeout: 1000 }, async () => {
  const view = fixture();
  const completion = view.loader.show()();
  view.input.isConnected = false;
  await view.advance(10000);
  await completion;
  assertRevealed(view);
  assert.equal(view.input.focusCalls, 0);
});

test('loading does not restore focus to an element outside the page', { timeout: 1000 }, async () => {
  const view = fixture();
  view.page.contains = () => false;
  const completion = view.loader.show()();
  await view.advance(10000);
  await completion;
  assertRevealed(view);
  assert.equal(view.input.focusCalls, 0);
});
