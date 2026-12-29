export type ThemeId =
  | 'yt-dark'
  | 'midnight'
  | 'graphite'
  | 'emerald'
  | 'light'
  | 'warm-light';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  mode: 'dark' | 'light';
  swatches: {
    canvas: string;
    surface: string;
    elevated: string;
    text: string;
    accent: string;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'yt-dark',
    name: 'Obsidian',
    description: 'Deep charcoal & blue',
    mode: 'dark',
    swatches: {
      canvas: '#0F0F0F',
      surface: '#181818',
      elevated: '#272727',
      text: '#F1F1F1',
      accent: '#3EA6FF',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'True OLED black',
    mode: 'dark',
    swatches: {
      canvas: '#000000',
      surface: '#0E0E0E',
      elevated: '#1C1C1C',
      text: '#FFFFFF',
      accent: '#3EA6FF',
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    description: 'Cool slate & cyan',
    mode: 'dark',
    swatches: {
      canvas: '#0D1117',
      surface: '#161B22',
      elevated: '#21262D',
      text: '#F0F6FC',
      accent: '#00F2FE',
    },
  },
  {
    id: 'emerald',
    name: 'Forest',
    description: 'Dark pine & emerald',
    mode: 'dark',
    swatches: {
      canvas: '#0B1210',
      surface: '#131D1A',
      elevated: '#1E2C28',
      text: '#ECFDF5',
      accent: '#10B981',
    },
  },
  {
    id: 'light',
    name: 'Clean Light',
    description: 'Bright white & blue',
    mode: 'light',
    swatches: {
      canvas: '#FFFFFF',
      surface: '#F8F8F8',
      elevated: '#EFEFEF',
      text: '#0F0F0F',
      accent: '#065FD4',
    },
  },
  {
    id: 'warm-light',
    name: 'Paper',
    description: 'Warm sand & amber',
    mode: 'light',
    swatches: {
      canvas: '#FAF8F5',
      surface: '#F2EFE9',
      elevated: '#E7E2D9',
      text: '#1C1917',
      accent: '#B45309',
    },
  },
];

const THEME_STORAGE_KEY = 'relay_theme_v2';
const LEGACY_THEME_KEY = 'relay_theme_v1';

const VALID_IDS = new Set<ThemeId>(THEME_PRESETS.map((t) => t.id));

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return Boolean(value && VALID_IDS.has(value as ThemeId));
}

export function getThemePreset(themeId: ThemeId): ThemePreset {
  return THEME_PRESETS.find((t) => t.id === themeId) || THEME_PRESETS[0];
}

export function getThemeMode(themeId: ThemeId): 'light' | 'dark' {
  return getThemePreset(themeId).mode;
}

export function loadStoredThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeId(saved)) return saved;
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'light') return 'light';
    if (legacy === 'dark') return 'yt-dark';
  } catch {
    // Ignore storage access errors
  }
  return 'yt-dark';
}

export function saveStoredThemeId(themeId: ThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
    localStorage.setItem(LEGACY_THEME_KEY, getThemeMode(themeId));
  } catch {
    // Ignore storage access errors
  }
}

export function applyThemeToDocument(themeId: ThemeId): void {
  const root = document.documentElement;
  const preset = getThemePreset(themeId);
  root.setAttribute('data-theme', preset.id);
  root.style.colorScheme = preset.mode;
  if (preset.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', preset.swatches.canvas);
  }
}
