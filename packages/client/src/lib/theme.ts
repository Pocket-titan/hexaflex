/**
 * Theme: follows the device (prefers-color-scheme) until the user picks one with the toggle.
 * An explicit choice is stored in localStorage and applied as <html data-theme="light|dark">.
 * index.html applies the stored choice before first paint, to avoid a flash of the wrong theme.
 */

export type Theme = 'light' | 'dark';

const KEY = 'hexaflex:theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export const systemTheme = (): Theme => (media().matches ? 'dark' : 'light');

export function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export const effectiveTheme = (): Theme => storedTheme() ?? systemTheme();

/** Must match --theme-fade in styles.css (plus a little slack). */
const FADE_MS = 300;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Marks the document as switching themes for the length of the fade. The colour tokens themselves fade
 * (see styles.css); this pauses per-element colour transitions so everything moves in lockstep.
 */
function markSwitching() {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => root.classList.remove('theme-switching'), FADE_MS);
}

// The device theme can change at any time (e.g. automatic dark mode at sunset): fade that too.
if (typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!storedTheme()) markSwitching();
  });
}

/** Picks a theme. Choosing the device's own theme clears the override, so we follow the device again. */
export function setTheme(theme: Theme) {
  const root = document.documentElement;
  markSwitching();
  try {
    if (theme === systemTheme()) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage blocked: the choice still applies for this page view.
  }
  if (theme === systemTheme()) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

/** Calls back when the device theme changes; returns an unsubscribe function. */
export function onSystemThemeChange(callback: () => void): () => void {
  const m = media();
  m.addEventListener('change', callback);
  return () => m.removeEventListener('change', callback);
}
