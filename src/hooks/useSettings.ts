import { useEffect, useState } from 'react';

export interface Settings { theme: 'auto' | 'light' | 'dark'; hints: boolean; blocked: boolean; preview: boolean }
const KEY = 'theboard-settings-v2';

function read(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return {
      theme: s && ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto',
      hints: s && typeof s.hints === 'boolean' ? s.hints : true,
      blocked: s && typeof s.blocked === 'boolean' ? s.blocked : true,
      preview: s && typeof s.preview === 'boolean' ? s.preview : false,
    };
  } catch {
    return { theme: 'auto', hints: true, blocked: true, preview: false };
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(read);
  useEffect(() => {
    const d = document.documentElement;
    if (settings.theme === 'auto') delete d.dataset.theme;
    else d.dataset.theme = settings.theme;
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);
  return { settings, setSettings };
}
