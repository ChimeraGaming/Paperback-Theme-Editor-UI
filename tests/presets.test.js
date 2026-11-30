import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { preparePreset } from '../src/presets.js';
import { createThemeFile } from '../src/files.js';

const catalog = JSON.parse(await readFile(new URL('../presets/themes.json', import.meta.url), 'utf8'));

/* ==============================
   COMMUNITY PRESET EXPORTS
   ============================== */

test('all 30 presets export current colors with both appearances and creator credit', async () => {
  assert.equal(catalog.themes.length, 30);
  for (const preset of catalog.themes) {
    const original = structuredClone(preset);
    const { theme } = preparePreset(preset);
    const file = createThemeFile(theme, preset.name);
    const output = JSON.parse(await file.text());
    for (const key of ['accent', 'primary', 'primaryText', 'background', 'foreground',
      'overlay', 'separator', 'text', 'textSecondary', 'secondary', 'secondaryText']) {
      assert.ok(output[key], `${preset.name}: missing ${key}`);
      for (const mode of ['lightColor', 'darkColor']) {
        for (const channel of ['red', 'green', 'blue', 'alpha']) {
          const value = output[key][mode][channel];
          assert.equal(typeof value, 'number');
          assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
        }
      }
    }
    assert.equal(Object.hasOwn(output, 'accentColor'), false);
    assert.equal(output.presetCredit.creator, preset.creator);
    assert.equal(output.presetCredit.source, preset.source);
    assert.ok(file.name.endsWith('.pbcolors'));
    assert.deepEqual(preset, original, 'Bundled original must not be mutated');
  }
});

test('creator credits include the community authors and original Spotify creator', () => {
  const credits = catalog.themes.map(preset => preset.creator).join(' ');
  for (const author of ['Celarye', 'Spot', 'Minty', 'borboss', 'Brandon']) assert.ok(credits.includes(author));
});

test('legacy adjustments are disclosed and preset edits do not change the originals', () => {
  const preset = catalog.themes.find(preset => preset.path.endsWith('/CelaryeBlue.pbcolors'));
  const { theme, adjustments } = preparePreset(preset);
  assert.ok(adjustments.some(note => note.includes('Limited')));
  assert.ok(adjustments.some(note => note.includes('accentTextColor')));
  theme.accent.darkColor.red = .42;
  assert.notEqual(preparePreset(preset).theme.accent.darkColor.red, .42);
});
