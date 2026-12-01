import test from 'node:test';
import assert from 'node:assert/strict';
import { newTheme } from '../src/new-theme.js';
import { roles, modes, parseTheme, serializeTheme } from '../src/theme.js';
import { submissionDraft } from '../src/submission-draft.js';

test('fresh themes contain only current neutral colors in both appearances', () => {
  const theme = newTheme();
  assert.deepEqual(Object.keys(theme).sort(), roles.map(([key]) => key).sort());
  for (const [key] of roles) for (const mode of modes) {
    const color = theme[key][mode];
    assert.equal(color.red, color.green);
    assert.equal(color.green, color.blue);
  }
  assert.deepEqual(parseTheme(serializeTheme(theme)), theme);
});

test('fresh theme instances and drafts carry no previous preset credits or values', () => {
  const first = newTheme();
  first.accent.darkColor.green = 1;
  first.presetCredit = { name: 'Spotify', creator: 'Upstream' };
  const fresh = newTheme();
  assert.notDeepEqual(first, fresh);
  assert.equal(fresh.presetCredit, undefined);
  const draft = submissionDraft(fresh, { title: 'Oreo', name: 'Oreo', creator: 'Example', version: 'Preview only' });
  assert.ok(!draft.body.includes('Spotify'));
});
