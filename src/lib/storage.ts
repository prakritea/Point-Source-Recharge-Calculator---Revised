import type { RechargeSite } from '../types';

const STORAGE_KEY = 'gw-recharge-gis-site-v1';

const RAW_API_BASE = import.meta.env.VITE_API_URL;
// Sync is opt-in: leave VITE_API_URL undefined to stay local-only, set it (or an
// empty string for same-origin) to enable PostGIS synchronization.
export const apiConfigured = RAW_API_BASE !== undefined;
const API_BASE = (RAW_API_BASE ?? '').replace(/\/+$/, '');
const API_KEY = import.meta.env.VITE_API_KEY?.trim();

function authHeaders(): Record<string, string> {
  return API_KEY ? { 'X-API-Key': API_KEY } : {};
}

export function loadLocalSite(): RechargeSite | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RechargeSite;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.wells)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalSite(site: RechargeSite): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(site));
  } catch {
    // Storage may be unavailable (private mode / full quota); ignore quietly.
  }
}

export interface SyncResult {
  ok: boolean;
  message: string;
}

export async function loadRemoteSite(): Promise<RechargeSite | null> {
  if (!apiConfigured) return null;
  try {
    const res = await fetch(`${API_BASE}/api/sites/latest`, { headers: authHeaders() });
    if (!res.ok) return null;
    const data = (await res.json()) as { site: RechargeSite | null };
    return data?.site ?? null;
  } catch {
    return null;
  }
}

export async function saveRemoteSite(site: RechargeSite): Promise<SyncResult> {
  if (!apiConfigured) {
    return { ok: false, message: 'Local only — set VITE_API_URL to sync with PostGIS.' };
  }
  try {
    const res = await fetch(`${API_BASE}/api/sites/${encodeURIComponent(site.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(site),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { ok: false, message: detail || `PostGIS sync failed (${res.status}).` };
    }
    return { ok: true, message: 'Synced to PostGIS.' };
  } catch {
    return { ok: false, message: 'PostGIS unavailable — changes kept locally.' };
  }
}
