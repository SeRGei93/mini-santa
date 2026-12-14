import crypto from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { config } from './config.js';

export interface AuthUser {
  id: number;
  first_name: string;
  last_name?: string | null;
  username?: string | null;
  photo_url?: string | null;
}

export const DEV_USERS: AuthUser[] = [
  { id: 1001, first_name: 'Алиса', last_name: 'Морозова', username: 'alisa_snow' },
  { id: 1002, first_name: 'Борис', last_name: 'Елкин', username: 'boris_tree' },
  { id: 1003, first_name: 'Вера', last_name: 'Зимина', username: 'vera_winter' },
  { id: 1004, first_name: 'Глеб', last_name: 'Снегирёв', username: 'gleb_gift' },
];

export function validateTelegramInitData(initData: string, botToken: string): AuthUser | null {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;

  const authDate = Number(params.get('auth_date') ?? '0');
  const nowSec = Math.floor(Date.now() / 1000);
  // Allow up to 24 hours of session lifetime for Mini App
  if (!Number.isFinite(authDate) || Math.abs(nowSec - authDate) > 86400) {
    return null;
  }

  const entries: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key !== 'hash') {
      entries.push(`${key}=${value}`);
    }
  }
  entries.sort();
  const dataCheckString = entries.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const hashBuf = Buffer.from(hash, 'hex');
  const computedBuf = Buffer.from(computedHash, 'hex');
  if (hashBuf.length !== computedBuf.length || !crypto.timingSafeEqual(hashBuf, computedBuf)) {
    return null;
  }

  const userJson = params.get('user');
  if (!userJson) return null;

  try {
    const parsed = JSON.parse(userJson) as Record<string, unknown>;
    if (typeof parsed.id !== 'number' || typeof parsed.first_name !== 'string') {
      return null;
    }
    return {
      id: parsed.id,
      first_name: parsed.first_name,
      last_name: typeof parsed.last_name === 'string' ? parsed.last_name : null,
      username: typeof parsed.username === 'string' ? parsed.username : null,
      photo_url: typeof parsed.photo_url === 'string' ? parsed.photo_url : null,
    };
  } catch {
    return null;
  }
}

export function extractAuthUser(request: FastifyRequest): AuthUser | null {
  const initData = request.headers['x-telegram-init-data'];
  if (typeof initData === 'string' && initData.trim().length > 0 && config.botToken) {
    const tgUser = validateTelegramInitData(initData.trim(), config.botToken);
    if (tgUser) return tgUser;
  }

  if (config.devAuthBypass) {
    const devUserHeader = request.headers['x-dev-user-id'];
    const devId = typeof devUserHeader === 'string' ? Number(devUserHeader) : DEV_USERS[0].id;
    const found = DEV_USERS.find((u) => u.id === devId);
    return found ?? DEV_USERS[0];
  }

  return null;
}
