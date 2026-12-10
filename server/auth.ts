import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';

export type UserRole = 'admin' | 'editor' | 'viewer';
export type ProjectRole = 'owner' | 'editor' | 'viewer';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
}

const SESSION_DAYS = Number(process.env.SESSION_DAYS ?? 14);

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validatePassword(password: string): string | null {
  if (password.length < 12) return 'Password must be at least 12 characters.';
  if (password.length > 200) return 'Password is too long.';
  return null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'base64');
  const expected = Buffer.from(parts[2], 'base64');
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function makeSessionToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  const hash = hashToken(token);
  return { token, hash };
}

export function hashToken(token: string): string {
  // Hashing avoids storing bearer tokens in plaintext.
  return scryptSync(token, 'session-salt', 32).toString('hex');
}

export async function createUser(
  pool: Pool,
  input: { email: string; displayName: string; password: string; role: UserRole }
): Promise<AuthUser> {
  const email = normalizeEmail(input.email);
  const passwordError = validatePassword(input.password);
  if (passwordError) throw new Error(passwordError);
  const passwordHash = hashPassword(input.password);
  const result = await pool.query(
    `INSERT INTO app_users (email, display_name, password_hash, role)
     VALUES ($1, $2, $3, $4)
     RETURNING id, email, display_name, role`,
    [email, input.displayName.trim() || email, passwordHash, input.role]
  );
  return mapUser(result.rows[0]);
}

export async function authenticateUser(pool: Pool, email: string, password: string): Promise<AuthUser | null> {
  const result = await pool.query(
    `SELECT id, email, display_name, role, password_hash, is_active
       FROM app_users WHERE email = $1`,
    [normalizeEmail(email)]
  );
  const row = result.rows[0];
  if (!row || !row.is_active) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return mapUser(row);
}

export async function createSession(pool: Pool, userId: string): Promise<{ token: string; expiresAt: string }> {
  const { token, hash } = makeSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await pool.query(
    `INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3::timestamptz)`,
    [userId, hash, expiresAt]
  );
  return { token, expiresAt };
}

export async function revokeSession(pool: Pool, token: string): Promise<void> {
  await pool.query(`UPDATE user_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`, [
    hashToken(token),
  ]);
}

export async function getUserForSession(pool: Pool, token: string): Promise<AuthUser | null> {
  const result = await pool.query(
    `SELECT u.id, u.email, u.display_name, u.role
       FROM user_sessions s
       JOIN app_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.revoked_at IS NULL
        AND s.expires_at > now()
        AND u.is_active = true`,
    [hashToken(token)]
  );
  const row = result.rows[0];
  if (!row) return null;
  await pool.query(`UPDATE user_sessions SET last_seen_at = now() WHERE token_hash = $1`, [hashToken(token)]);
  return mapUser(row);
}

export async function ensureProjectAccess(
  pool: Pool,
  projectId: string,
  user: AuthUser,
  required: ProjectRole
): Promise<boolean> {
  if (user.role === 'admin') return true;
  const result = await pool.query(
    `SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2`,
    [projectId, user.id]
  );
  const role = result.rows[0]?.role as ProjectRole | undefined;
  if (!role) return false;
  if (required === 'viewer') return ['owner', 'editor', 'viewer'].includes(role);
  if (required === 'editor') return ['owner', 'editor'].includes(role);
  return role === 'owner';
}

export async function upsertProject(
  pool: Pool,
  project: { id: string; name: string },
  user: AuthUser
): Promise<void> {
  await pool.query(
    `INSERT INTO projects (id, name, owner_user_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
    [project.id, project.name, user.id]
  );
  await pool.query(
    `INSERT INTO project_members (project_id, user_id, role)
     VALUES ($1, $2, 'owner')
     ON CONFLICT (project_id, user_id) DO NOTHING`,
    [project.id, user.id]
  );
}

export async function recordAudit(
  pool: Pool,
  input: { projectId?: string | null; actorUserId?: string | null; action: string; detail?: unknown }
): Promise<void> {
  await pool.query(
    `INSERT INTO audit_events (project_id, actor_user_id, action, detail)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [input.projectId ?? null, input.actorUserId ?? null, input.action, JSON.stringify(input.detail ?? {})]
  );
}

function mapUser(row: any): AuthUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
  };
}
