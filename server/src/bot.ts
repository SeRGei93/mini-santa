import { Bot, InlineKeyboard } from 'grammy';
import { config } from './config.js';
import { getDb, markBotStarted, type RoomRow } from './db.js';

let bot: Bot | null = null;
let resolvedBotUsername = config.botUsername;

export function getBotUsername(): string {
  return resolvedBotUsername;
}

export function buildRoomMiniAppUrl(roomCode?: string): string {
  if (resolvedBotUsername && config.miniAppShortName) {
    const base = `https://t.me/${resolvedBotUsername}/${config.miniAppShortName}`;
    return roomCode ? `${base}?startapp=room_${roomCode}` : base;
  }
  const base = config.miniAppUrl;
  return roomCode ? `${base}?room=${encodeURIComponent(roomCode)}` : base;
}

export async function startBot(): Promise<void> {
  if (!config.botToken) {
    console.log('[bot] BOT_TOKEN not set — Telegram bot disabled (running in local/dev mode).');
    return;
  }

  bot = new Bot(config.botToken);

  bot.command('start', async (ctx) => {
    if (ctx.from) {
      markBotStarted(getDb(), {
        id: ctx.from.id,
        first_name: ctx.from.first_name,
        last_name: ctx.from.last_name ?? null,
        username: ctx.from.username ?? null,
      });
    }

    const payload = (ctx.match ?? '').trim();
    if (payload === 'notify') {
      const keyboard = new InlineKeyboard().webApp('🎅 Вернуться в Тайного Санту', config.miniAppUrl);
      await ctx.reply(
        '🔔 Уведомления включены! Я напишу, как только пройдёт жеребьёвка или твой Тайный Санта пришлёт сообщение.',
        { reply_markup: keyboard }
      );
      return;
    }

    const roomCode = payload.startsWith('room_') ? payload.slice(5) : undefined;
    const webAppUrl = roomCode
      ? `${config.miniAppUrl}?room=${encodeURIComponent(roomCode)}`
      : config.miniAppUrl;

    const keyboard = new InlineKeyboard().webApp(
      roomCode ? '🎄 Открыть комнату' : '🎅 Открыть Тайного Санту',
      webAppUrl
    );

    const text = roomCode
      ? '🎄 Тебя пригласили в игру «Тайный Санта»!\n\nНажми кнопку ниже, чтобы зайти в комнату, заполнить вишлист и дождаться жеребьёвки.'
      : '🎅 Привет! Это «Тайный Санта».\n\nСоздавай комнаты для друзей или коллег, заполняй вишлист, настраивай исключения пар и общайся анонимно со своим подопечным.';

    await ctx.reply(text, { reply_markup: keyboard });
  });

  bot.catch((err) => {
    console.error('[bot] Error:', err.message);
  });

  try {
    const me = await bot.api.getMe();
    resolvedBotUsername = me.username ?? resolvedBotUsername;
    console.log(`[bot] Started as @${resolvedBotUsername}`);
    void bot.start({ drop_pending_updates: true });
  } catch (err) {
    console.error('[bot] Failed to initialize bot:', err);
    bot = null;
  }
}

export async function stopBot(): Promise<void> {
  if (bot) {
    await bot.stop();
    bot = null;
  }
}

export async function notifyDrawComplete(room: RoomRow, participantIds: number[]): Promise<void> {
  if (!bot) return;
  const webAppUrl = `${config.miniAppUrl}?room=${encodeURIComponent(room.code)}`;
  const keyboard = new InlineKeyboard().webApp('🎁 Узнать своего подопечного', webAppUrl);
  const text = `✨ В комнате «${room.title}» прошла жеребьёвка!\n\nОткрой приложение, чтобы распаковать подарок и увидеть, кому ты даришь в этом году.`;

  await Promise.allSettled(
    participantIds.map((userId) =>
      bot!.api.sendMessage(userId, text, { reply_markup: keyboard }).catch(() => undefined)
    )
  );
}

export async function notifyAnonymousMessage(
  room: RoomRow,
  targetUserId: number,
  senderRole: 'santa' | 'recipient',
  preview: string
): Promise<void> {
  if (!bot) return;
  const webAppUrl = `${config.miniAppUrl}?room=${encodeURIComponent(room.code)}`;
  const keyboard = new InlineKeyboard().webApp('💬 Открыть анонимный чат', webAppUrl);
  const clipped = preview.length > 120 ? `${preview.slice(0, 117)}...` : preview;
  const title =
    senderRole === 'santa'
      ? `🎅 Твой Тайный Санта в комнате «${room.title}» написал:`
      : `🎁 Твой подопечный в комнате «${room.title}» ответил:`;

  await bot.api
    .sendMessage(targetUserId, `${title}\n\n«${clipped}»`, { reply_markup: keyboard })
    .catch(() => undefined);
}

export async function notifyWishlistFilled(room: RoomRow, santaUserId: number): Promise<void> {
  if (!bot) return;
  const webAppUrl = `${config.miniAppUrl}?room=${encodeURIComponent(room.code)}`;
  const keyboard = new InlineKeyboard().webApp('🎁 Посмотреть вишлист', webAppUrl);
  const text = `🎁 Твой подопечный в комнате «${room.title}» заполнил вишлист!\n\nОткрой приложение, чтобы посмотреть пожелания к подарку.`;

  await bot.api.sendMessage(santaUserId, text, { reply_markup: keyboard }).catch(() => undefined);
}
