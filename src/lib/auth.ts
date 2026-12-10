export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: 'admin' | 'editor' | 'viewer';
}

export interface ProjectSummary {
  id: string;
  name: string;
  role: 'owner' | 'editor' | 'viewer';
  createdAt: string;
  updatedAt: string;
}

const RAW_API_BASE = import.meta.env.VITE_API_URL;
export const apiConfigured = RAW_API_BASE !== undefined;
const API_BASE = (RAW_API_BASE ?? '').replace(/\/+$/, '');

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status}).`);
  }
  return data as T;
}

export async function getMe(): Promise<AuthUser | null> {
  if (!apiConfigured) return null;
  try {
    const data = await request<{ user: AuthUser }>('/api/auth/me');
    return data.user;
  } catch {
    return null;
  }
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const data = await request<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function register(input: { email: string; password: string; displayName: string }): Promise<AuthUser> {
  const data = await request<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function logout(): Promise<void> {
  if (!apiConfigured) return;
  await request('/api/auth/logout', { method: 'POST' });
}

export async function listProjects(): Promise<ProjectSummary[]> {
  if (!apiConfigured) return [];
  const data = await request<{ projects: ProjectSummary[] }>('/api/projects');
  return data.projects;
}

export async function createProject(name: string): Promise<{ id: string; name: string }> {
  const data = await request<{ project: { id: string; name: string } }>('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return data.project;
}
