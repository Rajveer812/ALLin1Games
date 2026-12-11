import { io, Socket } from 'socket.io-client';

const TOKEN_KEY = 'squadplay_token';
const USERNAME_COOKIE = 'squadplay_last_user';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getSavedUsernameCookie(): string {
  const match = document.cookie
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${USERNAME_COOKIE}=`));
  if (!match) return '';
  try {
    return decodeURIComponent(match.split('=')[1] || '');
  } catch {
    return '';
  }
}

export function setSavedUsernameCookie(username: string) {
  if (!username) return;
  const maxAge = 60 * 60 * 24 * 30;
  document.cookie = `${USERNAME_COOKIE}=${encodeURIComponent(username)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function createSocketConnection(token?: string | null): Socket {
  return io({
    auth: token ? { token } : undefined,
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 600,
  });
}
