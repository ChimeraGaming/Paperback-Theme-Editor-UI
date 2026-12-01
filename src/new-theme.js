import { parseTheme } from './theme.js';

/* ==============================
   FRESH THEME COLORS
   ============================== */

// Original neutral defaults. Starting fresh does not copy preset data or credits.
export function newTheme() {
  const colors = {
    accent: ['#343434', '#EFEFEF'],
    primary: ['#343434', '#EFEFEF'],
    primaryText: ['#FFFFFF', '#171717'],
    foreground: ['#F0F0F0', '#252525'],
    background: ['#FAFAFA', '#121212'],
    overlay: ['#000000', '#000000'],
    separator: ['#CCCCCC', '#494949'],
    text: ['#202020', '#FAFAFA'],
    textSecondary: ['#5E5E5E', '#C5C5C5'],
    secondary: ['#E2E2E2', '#393939'],
    secondaryText: ['#303030', '#EFEFEF']
  };
  const theme = {};
  for (const [key, values] of Object.entries(colors)) {
    theme[key] = Object.fromEntries(['lightColor', 'darkColor'].map((mode, index) => {
      const hex = values[index].slice(1);
      return [mode, { red: parseInt(hex.slice(0, 2), 16) / 255,
        green: parseInt(hex.slice(2, 4), 16) / 255, blue: parseInt(hex.slice(4, 6), 16) / 255,
        alpha: key === 'overlay' ? (index ? .35 : .2) : 1 }];
    }));
  }
  return parseTheme(JSON.stringify(theme));
}
