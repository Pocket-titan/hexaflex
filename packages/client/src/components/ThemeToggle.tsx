import { useEffect, useState } from 'react';
import { effectiveTheme, onSystemThemeChange, setTheme, type Theme } from '../lib/theme.ts';

const Sun = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

const Moon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
  </svg>
);

/** Small fixed button, top right: a sun in light theme, a moon in dark theme. */
export function ThemeToggle() {
  const [theme, setThemeState] = useState<Theme>(effectiveTheme);

  // Follow the device while the user hasn't picked a theme themselves.
  useEffect(() => onSystemThemeChange(() => setThemeState(effectiveTheme())), []);

  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="corner-button corner-button--slot-1"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => {
        setTheme(next);
        setThemeState(next);
      }}
    >
      {theme === 'dark' ? <Moon /> : <Sun />}
    </button>
  );
}
