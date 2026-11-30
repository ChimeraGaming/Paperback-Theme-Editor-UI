import { serializeTheme } from './theme.js';
import { repository } from './submissions.js';

/* ==============================
   SUBMISSION DRAFT
   ============================== */

export function submissionDraft(theme, { title, name, creator, version }) {
  for (const [label, value, limit] of [['Title', title, 120], ['Theme name', name, 80], ['Creator', creator, 160], ['Paperback version', version, 120]]) {
    if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\r\n]/.test(value)) {
      throw new Error(`Enter a ${label.toLowerCase()} on one line.`);
    }
  }
  const json = JSON.stringify(JSON.parse(serializeTheme(theme)));
  const longestFence = Math.max(2, ...(json.match(/`+/g) || []).map(run => run.length));
  const fence = '`'.repeat(longestFence + 1);
  const clean = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  const credit = theme.presetCredit;
  const description = credit && clean(credit.creator)
    ? `Based on ${clean(credit.name) || 'a community preset'} by ${clean(credit.creator)}. Source: ${clean(credit.source)}. Preset supplied under MIT; original credits are retained.`
    : 'Palette submitted from Paperback Theme Editor UI. See the theme JSON for any retained source metadata and credits.';
  const body = [
    '### Theme name', '', name.trim(), '',
    '### Creator credit', '', creator.trim(), '',
    '### Description and credits', '', description, '',
    '### Theme JSON', '', `${fence}json`, json, fence, '',
    '### Paperback version checked', '', version.trim(), '',
    '### Permission and credit', '',
    '- [x] I have permission to submit this theme and have credited any original creators.',
    "- [x] I agree to share my contribution under this project's MIT license, with required upstream notices preserved."
  ].join('\n');
  const url = new URL(`https://github.com/${repository}/issues/new`);
  url.searchParams.set('title', '[Theme] ' + title.trim().replace(/^\[Theme\]\s*/i, ''));
  url.searchParams.set('body', body);
  return { title: url.searchParams.get('title'), body, url: url.href };
}
