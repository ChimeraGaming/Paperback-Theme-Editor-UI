import { parseTheme } from './theme.js';

/* ==============================
   LEGACY COMMUNITY PRESETS
   ============================== */

export function preparePreset(preset) {
  const theme = structuredClone(preset.theme);
  const adjustments = [];
  if (Object.hasOwn(theme, 'accent')) {
    theme.presetCredit = { name: preset.name, creator: preset.creator, source: preset.source };
    return { theme: parseTheme(JSON.stringify(theme)), adjustments };
  }
  const fallbacks = {
    accentTextColor: 'bodyTextColor',
    buttonNormalBackgroundColor: 'accentColor',
    buttonNormalTextColor: 'accentTextColor'
  };
  for (const [key, fallback] of Object.entries(fallbacks)) {
    if (!Object.hasOwn(theme, key)) {
      theme[key] = structuredClone(theme[fallback]);
      adjustments.push(`Added ${key} from ${fallback}.`);
    }
  }
  // A few legacy basic themes contain extended RGB values just above 1.
  for (const [key, value] of Object.entries(theme)) {
    for (const mode of ['lightColor', 'darkColor']) {
      const color = value?.[mode];
      if (!color) continue;
      for (const channel of ['red', 'green', 'blue']) {
        if (typeof color[channel] === 'number' && (color[channel] < 0 || color[channel] > 1)) {
          color[channel] = Math.max(0, Math.min(1, color[channel]));
          adjustments.push(`Limited ${key} ${mode} ${channel} to the supported range.`);
        }
      }
    }
  }
  // Preserve upstream metadata and retain the credited authors in edited exports.
  theme.presetCredit = { name: preset.name, creator: preset.creator, source: preset.source };
  return { theme: parseTheme(JSON.stringify(theme)), adjustments };
}
