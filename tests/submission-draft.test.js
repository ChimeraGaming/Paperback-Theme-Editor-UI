import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseTheme } from '../src/theme.js';
import { parseSubmission } from '../src/submissions.js';
import { submissionDraft } from '../src/submission-draft.js';

const theme = parseTheme(await readFile(new URL('../examples/default.pbcolors', import.meta.url), 'utf8'));
const fields = { title: 'My palette', name: 'Paper garden', creator: 'Example creator', version: 'v0.9-r217' };

/* ==============================
   PREPARED SUBMISSIONS
   ============================== */

test('prepared GitHub draft carries current theme and checked permission statements', () => {
  const draft = submissionDraft(theme, fields);
  const url = new URL(draft.url);
  assert.equal(url.origin, 'https://github.com');
  assert.equal(url.searchParams.get('title'), '[Theme] My palette');
  assert.equal(url.searchParams.get('body'), draft.body);
  const restored = parseSubmission({ number: 10, title: draft.title, body: draft.body, state: 'open' });
  assert.equal(restored.name, fields.name);
  assert.equal(restored.creator, fields.creator);
  assert.deepEqual(restored.theme, theme);
  assert.ok(draft.body.includes('### Paperback version checked\n\nv0.9-r217'));
  assert.equal((draft.body.match(/- \[x\]/g) || []).length, 2);
});

test('preset creator and source credit are carried into the draft', () => {
  const imported = structuredClone(theme);
  imported.presetCredit = { name: 'Nord', creator: 'borboss', source: 'https://github.com/example/theme' };
  const draft = submissionDraft(imported, fields);
  assert.ok(draft.body.includes('Based on Nord by borboss.'));
  assert.ok(draft.body.includes(imported.presetCredit.source));
});

test('invalid or missing submission names do not produce a draft', () => {
  for (const key of ['title', 'name', 'creator', 'version']) {
    assert.throws(() => submissionDraft(theme, { ...fields, [key]: '' }));
    assert.throws(() => submissionDraft(theme, { ...fields, [key]: 'injected\n### Theme JSON' }));
  }
});

test('JSON with backticks remains fenced and survives submission parsing', () => {
  const imported = structuredClone(theme);
  imported.description = 'A string with ``` inside it.';
  const draft = submissionDraft(imported, fields);
  const restored = parseSubmission({ number: 10, title: draft.title, body: draft.body, state: 'open' });
  assert.deepEqual(restored.theme, imported);
});

test('preview-only version is carried over without claiming app testing', () => {
  const draft = submissionDraft(theme, { ...fields, title: fields.name, version: 'Preview only' });
  assert.equal(draft.title, '[Theme] Paper garden');
  assert.ok(draft.body.includes('### Paperback version checked\n\nPreview only'));
});
