import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseTheme, setThemeColor, copyAppearanceColors, colorHex, serializeTheme } from '../src/theme.js';

const fixture = await readFile(new URL('../examples/default.pbcolors', import.meta.url), 'utf8');

/* ==============================
   LINKED LIGHT AND DARK EDITS
   ============================== */

test('linked edits match the whole selected palette and opacity while preserving metadata', () => {
  for (const mode of ['lightColor', 'darkColor']) {
    const theme = parseTheme(fixture);
    theme.accent.lightColor.alpha = .25;
    theme.accent.darkColor.alpha = .7;
    theme.accent.lightColor.note = 'light';
    theme.accent.darkColor.note = 'dark';
    const sourceBackground = structuredClone(theme.background[mode]);
    const sourceAlpha = theme.accent[mode].alpha;
    setThemeColor(theme, 'accent', mode, 'hex', '#A1B2C3', true);
    for (const appearance of ['lightColor', 'darkColor']) assert.equal(colorHex(theme.accent[appearance]), '#A1B2C3');
    assert.equal(theme.accent.lightColor.alpha, sourceAlpha);
    assert.equal(theme.accent.darkColor.alpha, sourceAlpha);
    assert.equal(theme.accent.lightColor.note, 'light');
    assert.equal(theme.accent.darkColor.note, 'dark');
    assert.deepEqual(theme.background.lightColor, sourceBackground);
    assert.deepEqual(theme.background.darkColor, sourceBackground);
  }
});

test('linked opacity edits copy the selected RGB values without losing precision', () => {
  const theme = parseTheme(fixture);
  const before = structuredClone(theme.overlay);
  setThemeColor(theme, 'overlay', 'darkColor', 'alpha', '0.625', true);
  for (const mode of ['lightColor', 'darkColor']) {
    assert.deepEqual(theme.overlay[mode], { ...before.darkColor, alpha: .625 });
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

test('copying an existing dark palette replaces every light color including opacity', () => {
  const theme = parseTheme(fixture);
  theme.foreground.darkColor.alpha = .625;
  const before = structuredClone(theme);
  copyAppearanceColors(theme, 'darkColor');
  for (const key of Object.keys(before)) {
    assert.deepEqual(theme[key].lightColor, before[key].darkColor);
    assert.deepEqual(theme[key].darkColor, before[key].darkColor);
  }
});

test('copying Light to Dark preserves source precision and destination metadata', () => {
  const theme = parseTheme(fixture);
  theme.creator = 'Example creator';
  theme.extra = { value: 'keep' };
  theme.accent.darkColor.note = 'Dark metadata';
  const source = structuredClone(theme.accent.lightColor);
  copyAppearanceColors(theme, 'lightColor');
  assert.deepEqual(theme.accent.darkColor, { ...source, note: 'Dark metadata' });
  assert.equal(theme.creator, 'Example creator');
  assert.deepEqual(theme.extra, { value: 'keep' });
});

test('copying a complete palette includes optional recognized colors', () => {
  const theme = parseTheme(fixture);
  theme.alert = structuredClone(theme.accent);
  theme.alert.darkColor.alpha = .4;
  const expected = structuredClone(theme.alert.darkColor);
  copyAppearanceColors(theme, 'darkColor');
  assert.deepEqual(theme.alert.lightColor, expected);
});

test('a malformed palette or source mode cannot leave a partial copy', () => {
  const theme = parseTheme(fixture);
  theme.secondaryText.darkColor.red = 'invalid';
  const before = structuredClone(theme);
  assert.throws(() => copyAppearanceColors(theme, 'darkColor'));
  assert.deepEqual(theme, before);
  assert.throws(() => copyAppearanceColors(theme, 'unknown'));
  assert.deepEqual(theme, before);
});
