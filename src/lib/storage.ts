import type { RechargeSite } from '../types';

const STORAGE_KEY = 'gw-recharge-gis-site-v1';

const RAW_API_BASE = import.meta.env.VITE_API_URL;
export const apiConfigured = RAW_API_BASE !== undefined;
const API_BASE = (RAW_API_BASE ?? '').replace(/\/+$/, '');

export function loadLocalSite(): RechargeSite | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RechargeSite;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.wells)) return null;
    return parsed;
  } catch { return null; }
}

export function saveLocalSite(site: RechargeSite): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(site)); } catch { /* ignore */ }
}

export interface SyncResult { ok: boolean; message: string; }

async function request(path: string, init: RequestInit = {}) {
  return fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });
}

export async function loadRemoteSite(projectId?: string | null): Promise<RechargeSite | null> {
  if (!apiConfigured || !projectId) return null;
  try {
    const res = await request(`/api/projects/${encodeURIComponent(projectId)}/site`);
    if (!res.ok) return null;
    const data = (await res.json()) as { site: RechargeSite | null };
    return data?.site ?? null;
  } catch { return null; }
}

export async function saveRemoteSite(site: RechargeSite, projectId?: string | null): Promise<SyncResult> {
  if (!apiConfigured) return { ok: false, message: 'Local only — set VITE_API_URL to enable server sync.' };
  if (!projectId) return { ok: false, message: 'Sign in and select a project to sync to the server.' };
  try {
    const res = await request(`/api/projects/${encodeURIComponent(projectId)}/site`, {
      method: 'PUT',
      body: JSON.stringify(site),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { ok: false, message: detail || `Server sync failed (${res.status}).` };
    }
    return { ok: true, message: 'Synced to project database.' };
  } catch {
    return { ok: false, message: 'Server unavailable — changes kept locally.' };
  }
}
