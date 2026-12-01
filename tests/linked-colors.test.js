import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseTheme, setThemeColor, colorHex, serializeTheme } from '../src/theme.js';

const fixture = await readFile(new URL('../examples/default.pbcolors', import.meta.url), 'utf8');

/* ==============================
   LINKED LIGHT AND DARK EDITS
   ============================== */

test('linked RGB edits work from either appearance and keep each opacity and metadata', () => {
  for (const mode of ['lightColor', 'darkColor']) {
    const theme = parseTheme(fixture);
    theme.accent.lightColor.alpha = .25;
    theme.accent.darkColor.alpha = .7;
    theme.accent.lightColor.note = 'light';
    theme.accent.darkColor.note = 'dark';
    const other = structuredClone(theme.background);
    setThemeColor(theme, 'accent', mode, 'hex', '#A1B2C3', true);
    for (const appearance of ['lightColor', 'darkColor']) assert.equal(colorHex(theme.accent[appearance]), '#A1B2C3');
    assert.equal(theme.accent.lightColor.alpha, .25);
    assert.equal(theme.accent.darkColor.alpha, .7);
    assert.equal(theme.accent.lightColor.note, 'light');
    assert.equal(theme.accent.darkColor.note, 'dark');
    assert.deepEqual(theme.background, other);
  }
});

test('linked opacity edits preserve different RGB values and their original precision', () => {
  const theme = parseTheme(fixture);
  const before = structuredClone(theme.overlay);
  setThemeColor(theme, 'overlay', 'darkColor', 'alpha', '0.625', true);
  for (const mode of ['lightColor', 'darkColor']) {
    assert.deepEqual(theme.overlay[mode], { ...before[mode], alpha: .625 });
  }
});

test('unchecked edits leave the other appearance entirely unchanged', () => {
  const theme = parseTheme(fixture);
  const before = structuredClone(theme.accent.lightColor);
  setThemeColor(theme, 'accent', 'darkColor', 'hex', '#123456', false);
  setThemeColor(theme, 'accent', 'darkColor', 'alpha', '.4', false);
  assert.deepEqual(theme.accent.lightColor, before);
  assert.equal(colorHex(theme.accent.darkColor), '#123456');
  assert.equal(theme.accent.darkColor.alpha, .4);
});

test('invalid linked entries leave both appearances unchanged', () => {
  const theme = parseTheme(fixture);
  const before = structuredClone(theme);
  for (const [field, value] of [['hex', '#12'], ['hex', 'bad'], ['alpha', ''], ['alpha', '2']]) {
    assert.throws(() => setThemeColor(theme, 'accent', 'darkColor', field, value, true));
    assert.deepEqual(theme, before);
  }
});

test('linked edits survive export and import without adding editor preferences', () => {
  const theme = parseTheme(fixture);
  setThemeColor(theme, 'text', 'lightColor', 'hex', '#F4F4F4', true);
  setThemeColor(theme, 'text', 'lightColor', 'alpha', '.9', true);
  const restored = parseTheme(serializeTheme(theme));
  assert.deepEqual(restored, theme);
  assert.equal(Object.hasOwn(restored, 'applyBoth'), false);
});

test('unsupported edit targets cannot alter a theme', () => {
  const theme = parseTheme(fixture);
  const before = structuredClone(theme);
  for (const [key, mode, field] of [['__proto__', 'darkColor', 'hex'], ['accent', 'unknown', 'hex'], ['accent', 'darkColor', 'unknown']]) {
    assert.throws(() => setThemeColor(theme, key, mode, field, '#123456', true));
    assert.deepEqual(theme, before);
  }
});
