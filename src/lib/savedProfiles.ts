import type { ChatUser, TransportMode } from '../types/chat';

export interface SavedProfileEntry {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl: string;
  mode: TransportMode;
  lastUsedAt: string;
}

const STORAGE_KEY = 'relay_saved_profiles_v1';

export function loadSavedProfiles(mode?: TransportMode): SavedProfileEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean = parsed
      .filter((item): item is SavedProfileEntry => Boolean(item && item.id && item.mode))
      .sort((a, b) => (b.lastUsedAt || '').localeCompare(a.lastUsedAt || ''));
    return mode ? clean.filter((p) => p.mode === mode) : clean;
  } catch {
    return [];
  }
}

export function rememberProfile(user: ChatUser, mode: TransportMode): SavedProfileEntry[] {
  const all = loadSavedProfiles();
  const entry: SavedProfileEntry = {
    id: user.id,
    name: user.name || user.phone || user.email || 'User',
    email: user.email || '',
    phone: user.phone || '',
    avatarUrl: user.avatarUrl || '',
    mode,
    lastUsedAt: new Date().toISOString(),
  };
  const filtered = all.filter((p) => !(p.mode === mode && p.id === user.id));
  const next = [entry, ...filtered].slice(0, 12);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next.filter((p) => p.mode === mode);
}

export function removeSavedProfile(profileId: string, mode: TransportMode): SavedProfileEntry[] {
  const all = loadSavedProfiles();
  const next = all.filter((p) => !(p.mode === mode && p.id === profileId));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next.filter((p) => p.mode === mode);
}
