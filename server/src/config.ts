import 'dotenv/config';
import path from 'node:path';

export const config = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  botToken: (process.env.BOT_TOKEN ?? '').trim(),
  botUsername: (process.env.BOT_USERNAME ?? '').trim().replace(/^@/, ''),
  miniAppShortName: (process.env.MINI_APP_SHORT_NAME ?? 'app').trim(),
  miniAppUrl: (process.env.MINI_APP_URL ?? 'http://localhost:5173').trim().replace(/\/+$/, ''),
  databasePath: path.resolve(process.cwd(), process.env.DATABASE_PATH ?? '../data/santa.db'),
  devAuthBypass:
    process.env.DEV_AUTH_BYPASS === 'true' ||
    (process.env.DEV_AUTH_BYPASS !== 'false' && !(process.env.BOT_TOKEN ?? '').trim()),
};
