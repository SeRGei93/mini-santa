import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from './config.js';
import { DEV_USERS, extractAuthUser, type AuthUser } from './auth.js';
import {
  getDb,
  parseWishlistLinks,
  upsertUser,
  type AssignmentRow,
  type ExclusionRow,
  type MessageRow,
  type ParticipantRow,
  type RoomDateOptionRow,
  type RoomDateVoteRow,
  type RoomMessageRow,
  type RoomRow,
  type UserRow,
  type WishlistLink,
} from './db.js';
import { computeDraw } from './draw.js';
import {
  buildRoomMiniAppUrl,
  getBotUsername,
  notifyAnonymousMessage,
  notifyDrawComplete,
  notifyWishlistFilled,
} from './bot.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

const createRoomSchema = z.object({
  title: z.string().trim().min(2, 'Название слишком короткое').max(80),
  description: z.string().trim().max(500).optional().default(''),
  budget: z.string().trim().max(60).optional().default(''),
  exchangeDate: z.string().trim().max(60).optional().default(''),
  pollDates: z
    .array(z.string().trim().max(60, 'Вариант даты слишком длинный (макс. 60 символов)'))
    .max(6, 'Максимум 6 вариантов даты')
    .optional()
    .default([]),
});

const updateRoomSchema = z.object({
  title: z.string().trim().min(2, 'Название слишком короткое').max(80).optional(),
  description: z.string().trim().max(500).optional(),
  budget: z.string().trim().max(60).optional(),
  exchangeDate: z.string().trim().max(60).optional(),
});

const datePollSchema = z.object({
  options: z
    .array(z.string().trim().max(60, 'Вариант даты слишком длинный (макс. 60 символов)'))
    .max(6, 'Максимум 6 вариантов даты'),
});

const dateVoteSchema = z.object({
  optionId: z.number().int().positive(),
});

function normalizePollOptions(raw: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= 6) break;
  }
  return result;
}

const transferOwnerSchema = z.object({
  newOwnerId: z.number().int().positive(),
});

const joinRoomSchema = z.object({
  code: z.string().trim().min(3).max(20),
});

const wishlistSchema = z.object({
  want: z.string().trim().max(1500).default(''),
  avoid: z.string().trim().max(800).default(''),
  links: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(80),
        url: z
          .string()
          .trim()
          .url('Нужна корректная ссылка (начинается с http:// или https://)')
          .max(500),
      })
    )
    .max(10)
    .default([]),
});

const exclusionSchema = z.object({
  giverId: z.number().int().positive(),
  receiverId: z.number().int().positive(),
  mutual: z.boolean().optional().default(true),
});

const messageSchema = z.object({
  body: z.string().trim().min(1, 'Сообщение не может быть пустым').max(1500),
});

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return out;
}

function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  db = getDb()
): AuthUser | null {
  const user = extractAuthUser(request);
  if (!user) {
    void reply.code(401).send({ error: 'Требуется авторизация через Telegram' });
    return null;
  }
  upsertUser(db, user);
  request.authUser = user;
  return user;
}

function formatUser(row: Omit<UserRow, 'bot_started_at'>) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    username: row.username,
    photoUrl: row.photo_url,
    displayName: [row.first_name, row.last_name].filter(Boolean).join(' '),
  };
}

function isWishlistFilled(wishlist: {
  want: string;
  avoid: string;
  links: WishlistLink[];
}): boolean {
  return (
    wishlist.want.trim().length > 0 ||
    wishlist.avoid.trim().length > 0 ||
    wishlist.links.length > 0
  );
}

export interface RouteNotifiers {
  notifyDrawComplete?: typeof notifyDrawComplete;
  notifyAnonymousMessage?: typeof notifyAnonymousMessage;
  notifyWishlistFilled?: typeof notifyWishlistFilled;
}

export async function registerRoutes(
  app: FastifyInstance,
  db = getDb(),
  notifiers: RouteNotifiers = {}
): Promise<void> {
  const auth = (request: FastifyRequest, reply: FastifyReply) => requireAuth(request, reply, db);
  const sendDrawComplete = notifiers.notifyDrawComplete ?? notifyDrawComplete;
  const sendAnonymousMessage = notifiers.notifyAnonymousMessage ?? notifyAnonymousMessage;
  const sendWishlistFilled = notifiers.notifyWishlistFilled ?? notifyWishlistFilled;

  app.get('/api/health', async () => ({ ok: true }));

  app.get('/api/me', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as UserRow;
    return {
      user: formatUser(row),
      devMode: config.devAuthBypass,
      devUsers: config.devAuthBypass
        ? DEV_USERS.map((u) => ({
            id: u.id,
            displayName: [u.first_name, u.last_name].filter(Boolean).join(' '),
            username: u.username ?? null,
          }))
        : [],
      botUsername: getBotUsername(),
      botStarted: Boolean(row.bot_started_at),
      miniAppShortName: config.miniAppShortName,
    };
  });

  app.get('/api/rooms', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const rows = db
      .prepare(
        `
        SELECT
          r.*,
          (SELECT COUNT(*) FROM participants p2 WHERE p2.room_id = r.id) AS participant_count,
          p.revealed_at
        FROM rooms r
        JOIN participants p ON p.room_id = r.id AND p.user_id = ?
        ORDER BY r.created_at DESC
      `
      )
      .all(user.id) as Array<RoomRow & { participant_count: number; revealed_at: string | null }>;

    return {
      rooms: rows.map((r) => ({
        id: r.id,
        code: r.code,
        title: r.title,
        description: r.description ?? '',
        budget: r.budget ?? '',
        exchangeDate: r.exchange_date ?? '',
        ownerId: r.owner_id,
        isOwner: r.owner_id === user.id,
        status: r.status,
        participantCount: r.participant_count,
        revealed: Boolean(r.revealed_at),
        createdAt: r.created_at,
        drawnAt: r.drawn_at,
      })),
    };
  });

  app.post('/api/rooms', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const parsed = createRoomSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Неверные данные' });
    }

    const id = crypto.randomUUID();
    let code = generateRoomCode();
    while (db.prepare('SELECT 1 FROM rooms WHERE code = ?').get(code)) {
      code = generateRoomCode();
    }

    const normalizedPollDates = normalizePollOptions(parsed.data.pollDates);

    const tx = db.transaction(() => {
      db.prepare(
        `
        INSERT INTO rooms (id, code, title, description, budget, exchange_date, owner_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'lobby')
      `
      ).run(
        id,
        code,
        parsed.data.title,
        parsed.data.description || null,
        parsed.data.budget || null,
        parsed.data.exchangeDate || null,
        user.id
      );

      db.prepare('INSERT INTO participants (room_id, user_id) VALUES (?, ?)').run(id, user.id);

      const insertOption = db.prepare(
        'INSERT INTO room_date_options (room_id, label, sort_order) VALUES (?, ?, ?)'
      );
      normalizedPollDates.forEach((label, idx) => {
        insertOption.run(id, label, idx);
      });
    });
    tx();

    return reply.code(201).send({ id, code });
  });

  app.post('/api/rooms/join', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const parsed = joinRoomSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Введите корректный код комнаты' });
    }

    const cleanCode = parsed.data.code.toUpperCase().replace(/^ROOM_/, '');
    const room = db.prepare('SELECT * FROM rooms WHERE code = ?').get(cleanCode) as
      | RoomRow
      | undefined;

    if (!room) {
      return reply.code(404).send({ error: 'Комната с таким кодом не найдена' });
    }

    const existing = db
      .prepare('SELECT 1 FROM participants WHERE room_id = ? AND user_id = ?')
      .get(room.id, user.id);

    if (!existing) {
      if (room.status === 'drawn') {
        return reply
          .code(409)
          .send({ error: 'В этой комнате жеребьёвка уже прошла, новые участники не принимаются' });
      }
      db.prepare('INSERT INTO participants (room_id, user_id) VALUES (?, ?)').run(room.id, user.id);
    }

    return { id: room.id, code: room.code };
  });

  app.get('/api/rooms/:id', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ? OR code = ?').get(id, id.toUpperCase()) as
      | RoomRow
      | undefined;

    if (!room) {
      return reply.code(404).send({ error: 'Комната не найдена' });
    }

    const meParticipant = db
      .prepare('SELECT * FROM participants WHERE room_id = ? AND user_id = ?')
      .get(room.id, user.id) as ParticipantRow | undefined;

    if (!meParticipant) {
      return reply.code(403).send({ error: 'Вы не состоите в этой комнате' });
    }

    const participants = db
      .prepare(
        `
        SELECT p.*, u.first_name, u.last_name, u.username, u.photo_url, u.updated_at
        FROM participants p
        JOIN users u ON u.id = p.user_id
        WHERE p.room_id = ?
        ORDER BY p.joined_at ASC
      `
      )
      .all(room.id) as Array<ParticipantRow & UserRow>;

    const isOwner = room.owner_id === user.id;

    const exclusions = isOwner
      ? (db
          .prepare('SELECT * FROM exclusions WHERE room_id = ? ORDER BY id ASC')
          .all(room.id) as ExclusionRow[])
      : [];

    let recipient: {
      user: ReturnType<typeof formatUser>;
      wishlist: { want: string; avoid: string; links: ReturnType<typeof parseWishlistLinks> };
    } | null = null;

    let chatStats = { asSantaCount: 0, withSantaCount: 0 };

    if (room.status === 'drawn') {
      const assignment = db
        .prepare('SELECT * FROM assignments WHERE room_id = ? AND giver_id = ?')
        .get(room.id, user.id) as AssignmentRow | undefined;

      if (assignment) {
        const rec = participants.find((p) => p.user_id === assignment.receiver_id);
        if (rec) {
          recipient = {
            user: formatUser({
              id: rec.user_id,
              first_name: rec.first_name,
              last_name: rec.last_name,
              username: rec.username,
              photo_url: rec.photo_url,
              updated_at: rec.updated_at,
            }),
            wishlist: {
              want: rec.wishlist_want,
              avoid: rec.wishlist_avoid,
              links: parseWishlistLinks(rec.wishlist_links),
            },
          };
        }
      }

      const asSantaCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM messages WHERE room_id = ? AND giver_id = ?')
          .get(room.id, user.id) as { c: number }
      ).c;

      const withSantaCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM messages WHERE room_id = ? AND receiver_id = ?')
          .get(room.id, user.id) as { c: number }
      ).c;

      chatStats = { asSantaCount, withSantaCount };
    }

    const roomChatCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM room_messages WHERE room_id = ?')
        .get(room.id) as { c: number }
    ).c;

    const dateOptionRows = db
      .prepare(
        'SELECT * FROM room_date_options WHERE room_id = ? ORDER BY sort_order ASC, id ASC'
      )
      .all(room.id) as RoomDateOptionRow[];

    const dateVoteRows = db
      .prepare(
        `
        SELECT
          v.option_id,
          v.room_id,
          v.user_id,
          v.created_at,
          u.first_name,
          u.last_name,
          u.username,
          u.photo_url,
          u.updated_at
        FROM room_date_votes v
        JOIN users u ON u.id = v.user_id
        WHERE v.room_id = ?
        ORDER BY v.created_at ASC, v.user_id ASC
      `
      )
      .all(room.id) as Array<RoomDateVoteRow & Omit<UserRow, 'id' | 'bot_started_at'>>;

    const votesByOption = new Map<number, typeof dateVoteRows>();
    const distinctVoters = new Set<number>();
    for (const v of dateVoteRows) {
      distinctVoters.add(v.user_id);
      const list = votesByOption.get(v.option_id);
      if (list) {
        list.push(v);
      } else {
        votesByOption.set(v.option_id, [v]);
      }
    }

    const totalParticipants = participants.length;
    const datePoll = {
      options: dateOptionRows.map((opt) => {
        const votes = votesByOption.get(opt.id) ?? [];
        const voteCount = votes.length;
        return {
          id: opt.id,
          label: opt.label,
          voteCount,
          percent: Math.round((voteCount / Math.max(1, totalParticipants)) * 100),
          votedByMe: votes.some((v) => v.user_id === user.id),
          voters: votes.map((v) =>
            formatUser({
              id: v.user_id,
              first_name: v.first_name,
              last_name: v.last_name,
              username: v.username,
              photo_url: v.photo_url,
              updated_at: v.updated_at,
            })
          ),
        };
      }),
      totalParticipants,
      totalVoters: distinctVoters.size,
    };

    const myWishlistLinks = parseWishlistLinks(meParticipant.wishlist_links);
    const myWishlist = {
      want: meParticipant.wishlist_want,
      avoid: meParticipant.wishlist_avoid,
      links: myWishlistLinks,
    };
    const myHasWishlist = isWishlistFilled(myWishlist);

    return {
      room: {
        id: room.id,
        code: room.code,
        title: room.title,
        description: room.description ?? '',
        budget: room.budget ?? '',
        exchangeDate: room.exchange_date ?? '',
        ownerId: room.owner_id,
        isOwner,
        status: room.status,
        createdAt: room.created_at,
        drawnAt: room.drawn_at,
        inviteUrl: buildRoomMiniAppUrl(room.code),
      },
      myWishlist,
      canEditWishlist: room.status === 'lobby' || !myHasWishlist,
      revealed: Boolean(meParticipant.revealed_at),
      participants: participants.map((p) => {
        const links = parseWishlistLinks(p.wishlist_links);
        return {
          user: formatUser({
            id: p.user_id,
            first_name: p.first_name,
            last_name: p.last_name,
            username: p.username,
            photo_url: p.photo_url,
            updated_at: p.updated_at,
          }),
          isOwner: p.user_id === room.owner_id,
          hasWishlist: isWishlistFilled({
            want: p.wishlist_want,
            avoid: p.wishlist_avoid,
            links,
          }),
          joinedAt: p.joined_at,
          ...(isOwner
            ? {
                revealed: Boolean(p.revealed_at),
                wishlist: {
                  want: p.wishlist_want,
                  avoid: p.wishlist_avoid,
                  links,
                },
              }
            : {}),
        };
      }),
      exclusions: exclusions.map((e) => ({
        id: e.id,
        giverId: e.giver_id,
        receiverId: e.receiver_id,
      })),
      recipient,
      chatStats,
      roomChatCount,
      datePoll,
    };
  });

  app.patch('/api/rooms/:id', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может менять настройки' });
    }

    const parsed = updateRoomSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Неверные данные' });
    }

    const nextTitle = parsed.data.title !== undefined ? parsed.data.title : room.title;
    const nextDescription =
      parsed.data.description !== undefined ? parsed.data.description || null : room.description;
    const nextBudget =
      parsed.data.budget !== undefined ? parsed.data.budget || null : room.budget;
    const nextExchangeDate =
      parsed.data.exchangeDate !== undefined ? parsed.data.exchangeDate || null : room.exchange_date;

    db.prepare(
      `
      UPDATE rooms
      SET title = ?, description = ?, budget = ?, exchange_date = ?
      WHERE id = ?
    `
    ).run(nextTitle, nextDescription, nextBudget, nextExchangeDate, room.id);

    return { ok: true };
  });

  app.delete('/api/rooms/:id', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может удалить комнату' });
    }

    db.prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
    return { ok: true };
  });

  app.post('/api/rooms/:id/regenerate-code', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может обновить код приглашения' });
    }

    let code = generateRoomCode();
    while (code === room.code || db.prepare('SELECT 1 FROM rooms WHERE code = ?').get(code)) {
      code = generateRoomCode();
    }

    db.prepare('UPDATE rooms SET code = ? WHERE id = ?').run(code, room.id);
    return { code, inviteUrl: buildRoomMiniAppUrl(code) };
  });

  app.post('/api/rooms/:id/transfer-owner', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может передать права' });
    }

    const parsed = transferOwnerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Укажите корректного участника' });
    }

    const { newOwnerId } = parsed.data;
    if (newOwnerId === room.owner_id) {
      return reply.code(400).send({ error: 'Этот участник уже является организатором' });
    }

    const target = db
      .prepare('SELECT 1 FROM participants WHERE room_id = ? AND user_id = ?')
      .get(room.id, newOwnerId);
    if (!target) {
      return reply.code(404).send({ error: 'Участник не найден в этой комнате' });
    }

    db.prepare('UPDATE rooms SET owner_id = ? WHERE id = ?').run(newOwnerId, room.id);
    return { ok: true };
  });

  app.put('/api/rooms/:id/participants/:userId/wishlist', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id, userId } = request.params as { id: string; userId: string };
    const targetId = Number(userId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return reply.code(400).send({ error: 'Некорректный ID участника' });
    }

    const parsed = wishlistSchema.safeParse(request.body);

    const outcome = db.transaction(() => {
      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
      if (!room) return { status: 404 as const, error: 'Комната не найдена' };
      if (room.owner_id !== user.id) {
        return { status: 403 as const, error: 'Только организатор может редактировать чужой вишлист' };
      }

      const target = db
        .prepare('SELECT * FROM participants WHERE room_id = ? AND user_id = ?')
        .get(room.id, targetId) as ParticipantRow | undefined;
      if (!target) return { status: 404 as const, error: 'Участник не найден в этой комнате' };

      if (!parsed.success) {
        return {
          status: 400 as const,
          error: parsed.error.issues[0]?.message ?? 'Неверные данные',
        };
      }

      const hadWishlist = isWishlistFilled({
        want: target.wishlist_want,
        avoid: target.wishlist_avoid,
        links: parseWishlistLinks(target.wishlist_links),
      });
      const willHaveWishlist = isWishlistFilled(parsed.data);

      db.prepare(
        `
        UPDATE participants
        SET wishlist_want = ?, wishlist_avoid = ?, wishlist_links = ?
        WHERE room_id = ? AND user_id = ?
      `
      ).run(
        parsed.data.want,
        parsed.data.avoid,
        JSON.stringify(parsed.data.links),
        room.id,
        targetId
      );

      let santaUserId: number | null = null;
      if (room.status === 'drawn' && !hadWishlist && willHaveWishlist) {
        const assignment = db
          .prepare('SELECT giver_id FROM assignments WHERE room_id = ? AND receiver_id = ?')
          .get(room.id, targetId) as { giver_id: number } | undefined;
        santaUserId = assignment?.giver_id ?? null;
      }

      return { status: 200 as const, notifyRoom: santaUserId !== null ? room : null, santaUserId };
    })();

    if (outcome.status !== 200) {
      return reply.code(outcome.status).send({ error: outcome.error });
    }

    if (outcome.notifyRoom && outcome.santaUserId !== null) {
      void sendWishlistFilled(outcome.notifyRoom, outcome.santaUserId);
    }

    return { ok: true };
  });

  app.post('/api/rooms/:id/reset-draw', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может сбросить жеребьёвку' });
    }
    if (room.status !== 'drawn') {
      return reply.code(409).send({ error: 'Жеребьёвка ещё не проводилась' });
    }

    const tx = db.transaction(() => {
      db.prepare('DELETE FROM assignments WHERE room_id = ?').run(room.id);
      db.prepare('DELETE FROM messages WHERE room_id = ?').run(room.id);
      db.prepare('UPDATE participants SET revealed_at = NULL WHERE room_id = ?').run(room.id);
      db.prepare("UPDATE rooms SET status = 'lobby', drawn_at = NULL WHERE id = ?").run(room.id);
    });
    tx();

    return { ok: true };
  });

  app.delete('/api/rooms/:id/participants/:userId', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id, userId } = request.params as { id: string; userId: string };
    const targetId = Number(userId);
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.status === 'drawn') {
      return reply.code(409).send({ error: 'Нельзя удалить участника после жеребьёвки' });
    }
    if (targetId === room.owner_id) {
      return reply.code(400).send({ error: 'Организатор не может покинуть комнату' });
    }
    if (user.id !== room.owner_id && user.id !== targetId) {
      return reply.code(403).send({ error: 'Недостаточно прав' });
    }

    const tx = db.transaction(() => {
      db.prepare('DELETE FROM participants WHERE room_id = ? AND user_id = ?').run(room.id, targetId);
      db.prepare(
        'DELETE FROM exclusions WHERE room_id = ? AND (giver_id = ? OR receiver_id = ?)'
      ).run(room.id, targetId, targetId);
      db.prepare('DELETE FROM room_date_votes WHERE room_id = ? AND user_id = ?').run(
        room.id,
        targetId
      );
    });
    tx();

    return { ok: true };
  });

  app.put('/api/rooms/:id/wishlist', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const parsed = wishlistSchema.safeParse(request.body);

    const outcome = db.transaction(() => {
      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
      if (!room) return { status: 404 as const, error: 'Комната не найдена' };

      const participant = db
        .prepare('SELECT * FROM participants WHERE room_id = ? AND user_id = ?')
        .get(room.id, user.id) as ParticipantRow | undefined;
      if (!participant) return { status: 403 as const, error: 'Вы не состоите в этой комнате' };

      if (!parsed.success) {
        return {
          status: 400 as const,
          error: parsed.error.issues[0]?.message ?? 'Неверные данные',
        };
      }

      const hadWishlist = isWishlistFilled({
        want: participant.wishlist_want,
        avoid: participant.wishlist_avoid,
        links: parseWishlistLinks(participant.wishlist_links),
      });
      const willHaveWishlist = isWishlistFilled(parsed.data);

      if (room.status === 'drawn') {
        if (hadWishlist) {
          return {
            status: 409 as const,
            error: 'После жеребьёвки нельзя редактировать уже заполненный вишлист',
          };
        }
        if (!willHaveWishlist) {
          return {
            status: 400 as const,
            error: 'Заполните хотя бы одно поле вишлиста или добавьте ссылку',
          };
        }
      }

      db.prepare(
        `
        UPDATE participants
        SET wishlist_want = ?, wishlist_avoid = ?, wishlist_links = ?
        WHERE room_id = ? AND user_id = ?
      `
      ).run(
        parsed.data.want,
        parsed.data.avoid,
        JSON.stringify(parsed.data.links),
        room.id,
        user.id
      );

      let santaUserId: number | null = null;
      if (room.status === 'drawn' && !hadWishlist && willHaveWishlist) {
        const assignment = db
          .prepare('SELECT giver_id FROM assignments WHERE room_id = ? AND receiver_id = ?')
          .get(room.id, user.id) as { giver_id: number } | undefined;
        santaUserId = assignment?.giver_id ?? null;
      }

      return { status: 200 as const, notifyRoom: santaUserId !== null ? room : null, santaUserId };
    })();

    if (outcome.status !== 200) {
      return reply.code(outcome.status).send({ error: outcome.error });
    }

    if (outcome.notifyRoom && outcome.santaUserId !== null) {
      void sendWishlistFilled(outcome.notifyRoom, outcome.santaUserId);
    }

    return { ok: true };
  });

  app.post('/api/rooms/:id/exclusions', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может настраивать исключения' });
    }
    if (room.status === 'drawn') {
      return reply.code(409).send({ error: 'Жеребьёвка уже проведена' });
    }

    const parsed = exclusionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Выберите двух разных участников' });
    }
    const { giverId, receiverId, mutual } = parsed.data;
    if (giverId === receiverId) {
      return reply.code(400).send({ error: 'Участник и так не может выпасть сам себе' });
    }

    const stmt = db.prepare(
      'INSERT OR IGNORE INTO exclusions (room_id, giver_id, receiver_id) VALUES (?, ?, ?)'
    );
    const tx = db.transaction(() => {
      stmt.run(room.id, giverId, receiverId);
      if (mutual) {
        stmt.run(room.id, receiverId, giverId);
      }
    });
    tx();

    return { ok: true };
  });

  app.delete('/api/rooms/:id/exclusions/:exclusionId', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id, exclusionId } = request.params as { id: string; exclusionId: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может удалять исключения' });
    }
    if (room.status === 'drawn') {
      return reply.code(409).send({ error: 'Жеребьёвка уже проведена' });
    }

    db.prepare('DELETE FROM exclusions WHERE id = ? AND room_id = ?').run(
      Number(exclusionId),
      room.id
    );
    return { ok: true };
  });

  app.post('/api/rooms/:id/draw', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может запустить жеребьёвку' });
    }
    if (room.status === 'drawn') {
      return reply.code(409).send({ error: 'Жеребьёвка уже проведена' });
    }

    const participantIds = (
      db.prepare('SELECT user_id FROM participants WHERE room_id = ?').all(room.id) as Array<{
        user_id: number;
      }>
    ).map((r) => r.user_id);

    if (participantIds.length < 3) {
      return reply
        .code(400)
        .send({ error: 'Для жеребьёвки нужно минимум 3 участника' });
    }

    const exclusions = (
      db
        .prepare('SELECT giver_id, receiver_id FROM exclusions WHERE room_id = ?')
        .all(room.id) as Array<{ giver_id: number; receiver_id: number }>
    ).map((e) => ({ giverId: e.giver_id, receiverId: e.receiver_id }));

    const assignments = computeDraw(participantIds, exclusions);
    if (!assignments) {
      return reply.code(422).send({
        error:
          'С текущими правилами исключений невозможно распределить пары. Удалите часть ограничений и попробуйте снова.',
      });
    }

    const insertAssignment = db.prepare(
      'INSERT INTO assignments (room_id, giver_id, receiver_id) VALUES (?, ?, ?)'
    );

    const tx = db.transaction(() => {
      for (const a of assignments) {
        insertAssignment.run(room.id, a.giverId, a.receiverId);
      }
      db.prepare("UPDATE rooms SET status = 'drawn', drawn_at = datetime('now') WHERE id = ?").run(
        room.id
      );
    });
    tx();

    void sendDrawComplete(room, participantIds);

    return { ok: true };
  });

  app.post('/api/rooms/:id/reveal', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    db.prepare(
      "UPDATE participants SET revealed_at = COALESCE(revealed_at, datetime('now')) WHERE room_id = ? AND user_id = ?"
    ).run(id, user.id);

    return { ok: true };
  });

  app.get('/api/rooms/:id/chat/:channel', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id, channel } = request.params as { id: string; channel: string };
    if (channel !== 'as-santa' && channel !== 'with-santa') {
      return reply.code(400).send({ error: 'Неверный канал чата' });
    }

    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room || room.status !== 'drawn') {
      return reply.code(404).send({ error: 'Анонимный чат доступен после жеребьёвки' });
    }

    const assignment =
      channel === 'as-santa'
        ? (db
            .prepare('SELECT * FROM assignments WHERE room_id = ? AND giver_id = ?')
            .get(room.id, user.id) as AssignmentRow | undefined)
        : (db
            .prepare('SELECT * FROM assignments WHERE room_id = ? AND receiver_id = ?')
            .get(room.id, user.id) as AssignmentRow | undefined);

    if (!assignment) {
      return reply.code(403).send({ error: 'Нет доступа к чату' });
    }

    const rows = db
      .prepare(
        `
        SELECT id, sender_role, body, created_at
        FROM messages
        WHERE room_id = ? AND giver_id = ? AND receiver_id = ?
        ORDER BY id ASC
      `
      )
      .all(room.id, assignment.giver_id, assignment.receiver_id) as Array<
      Pick<MessageRow, 'id' | 'sender_role' | 'body' | 'created_at'>
    >;

    const myRole = channel === 'as-santa' ? 'santa' : 'recipient';

    return {
      messages: rows.map((m) => ({
        id: m.id,
        senderRole: m.sender_role,
        isMine: m.sender_role === myRole,
        body: m.body,
        createdAt: m.created_at,
      })),
    };
  });

  app.post('/api/rooms/:id/chat/:channel', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id, channel } = request.params as { id: string; channel: string };
    if (channel !== 'as-santa' && channel !== 'with-santa') {
      return reply.code(400).send({ error: 'Неверный канал чата' });
    }

    const parsed = messageSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Пустое сообщение' });
    }

    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room || room.status !== 'drawn') {
      return reply.code(404).send({ error: 'Анонимный чат доступен после жеребьёвки' });
    }

    const assignment =
      channel === 'as-santa'
        ? (db
            .prepare('SELECT * FROM assignments WHERE room_id = ? AND giver_id = ?')
            .get(room.id, user.id) as AssignmentRow | undefined)
        : (db
            .prepare('SELECT * FROM assignments WHERE room_id = ? AND receiver_id = ?')
            .get(room.id, user.id) as AssignmentRow | undefined);

    if (!assignment) {
      return reply.code(403).send({ error: 'Нет доступа к чату' });
    }

    const senderRole: 'santa' | 'recipient' = channel === 'as-santa' ? 'santa' : 'recipient';
    const targetUserId = channel === 'as-santa' ? assignment.receiver_id : assignment.giver_id;

    const info = db
      .prepare(
        `
        INSERT INTO messages (room_id, giver_id, receiver_id, sender_role, body)
        VALUES (?, ?, ?, ?, ?)
      `
      )
      .run(room.id, assignment.giver_id, assignment.receiver_id, senderRole, parsed.data.body);

    void sendAnonymousMessage(room, targetUserId, senderRole, parsed.data.body);

    return reply.code(201).send({
      id: Number(info.lastInsertRowid),
      senderRole,
      isMine: true,
      body: parsed.data.body,
      createdAt: new Date().toISOString(),
    });
  });

  app.get('/api/rooms/:id/room-chat', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) {
      return reply.code(404).send({ error: 'Комната не найдена' });
    }

    const isParticipant = db
      .prepare('SELECT 1 FROM participants WHERE room_id = ? AND user_id = ?')
      .get(room.id, user.id);
    if (!isParticipant) {
      return reply.code(403).send({ error: 'Вы не состоите в этой комнате' });
    }

    const rows = db
      .prepare(
        `
        SELECT
          m.id,
          m.user_id,
          m.body,
          m.created_at,
          u.first_name,
          u.last_name,
          u.username,
          u.photo_url,
          u.updated_at
        FROM (
          SELECT id, user_id, body, created_at
          FROM room_messages
          WHERE room_id = ?
          ORDER BY id DESC
          LIMIT 200
        ) m
        JOIN users u ON u.id = m.user_id
        ORDER BY m.id ASC
      `
      )
      .all(room.id) as Array<
      Pick<RoomMessageRow, 'id' | 'user_id' | 'body' | 'created_at'> &
        Omit<UserRow, 'id' | 'bot_started_at'>
    >;

    return {
      messages: rows.map((m) => ({
        id: m.id,
        body: m.body,
        createdAt: m.created_at,
        isMine: m.user_id === user.id,
        user: formatUser({
          id: m.user_id,
          first_name: m.first_name,
          last_name: m.last_name,
          username: m.username,
          photo_url: m.photo_url,
          updated_at: m.updated_at,
        }),
      })),
    };
  });

  app.post('/api/rooms/:id/room-chat', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const parsed = messageSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Пустое сообщение' });
    }

    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) {
      return reply.code(404).send({ error: 'Комната не найдена' });
    }

    const isParticipant = db
      .prepare('SELECT 1 FROM participants WHERE room_id = ? AND user_id = ?')
      .get(room.id, user.id);
    if (!isParticipant) {
      return reply.code(403).send({ error: 'Вы не состоите в этой комнате' });
    }

    const info = db
      .prepare(
        `
        INSERT INTO room_messages (room_id, user_id, body)
        VALUES (?, ?, ?)
      `
      )
      .run(room.id, user.id, parsed.data.body);

    const createdId = Number(info.lastInsertRowid);
    const createdRow = db
      .prepare('SELECT id, body, created_at FROM room_messages WHERE id = ?')
      .get(createdId) as Pick<RoomMessageRow, 'id' | 'body' | 'created_at'>;
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as UserRow;

    return reply.code(201).send({
      id: createdRow.id,
      body: createdRow.body,
      createdAt: createdRow.created_at,
      isMine: true,
      user: formatUser(userRow),
    });
  });

  app.delete('/api/rooms/:id/room-chat/:messageId', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id, messageId } = request.params as { id: string; messageId: string };
    const msgId = Number(messageId);
    if (!Number.isInteger(msgId) || msgId <= 0) {
      return reply.code(400).send({ error: 'Некорректный ID сообщения' });
    }

    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) {
      return reply.code(404).send({ error: 'Комната не найдена' });
    }

    const isParticipant = db
      .prepare('SELECT 1 FROM participants WHERE room_id = ? AND user_id = ?')
      .get(room.id, user.id);
    if (!isParticipant) {
      return reply.code(403).send({ error: 'Вы не состоите в этой комнате' });
    }

    const message = db
      .prepare('SELECT * FROM room_messages WHERE id = ? AND room_id = ?')
      .get(msgId, room.id) as RoomMessageRow | undefined;
    if (!message) {
      return reply.code(404).send({ error: 'Сообщение не найдено' });
    }

    if (message.user_id !== user.id && room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Удалять можно только свои сообщения' });
    }

    db.prepare('DELETE FROM room_messages WHERE id = ? AND room_id = ?').run(msgId, room.id);
    return { ok: true };
  });

  app.put('/api/rooms/:id/date-poll', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });
    if (room.owner_id !== user.id) {
      return reply.code(403).send({ error: 'Только организатор может настраивать голосование за дату' });
    }

    const parsed = datePollSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Неверные данные' });
    }

    const normalized = normalizePollOptions(parsed.data.options);

    const tx = db.transaction(() => {
      const existing = db
        .prepare('SELECT id, label FROM room_date_options WHERE room_id = ? ORDER BY sort_order ASC, id ASC')
        .all(room.id) as Array<{ id: number; label: string }>;

      const existingByLabel = new Map<string, number>();
      for (const row of existing) {
        if (!existingByLabel.has(row.label)) {
          existingByLabel.set(row.label, row.id);
        }
      }

      const keepIds = new Set<number>();
      const updateOrder = db.prepare('UPDATE room_date_options SET sort_order = ? WHERE id = ?');
      const insertOption = db.prepare(
        'INSERT INTO room_date_options (room_id, label, sort_order) VALUES (?, ?, ?)'
      );

      normalized.forEach((label, idx) => {
        const existingId = existingByLabel.get(label);
        if (existingId !== undefined) {
          keepIds.add(existingId);
          updateOrder.run(idx, existingId);
        } else {
          insertOption.run(room.id, label, idx);
        }
      });

      const deleteOption = db.prepare('DELETE FROM room_date_options WHERE id = ? AND room_id = ?');
      for (const row of existing) {
        if (!keepIds.has(row.id)) {
          deleteOption.run(row.id, room.id);
        }
      }
    });
    tx();

    return { ok: true };
  });

  app.post('/api/rooms/:id/date-poll/vote', async (request, reply) => {
    const user = auth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
    if (!room) return reply.code(404).send({ error: 'Комната не найдена' });

    const isParticipant = db
      .prepare('SELECT 1 FROM participants WHERE room_id = ? AND user_id = ?')
      .get(room.id, user.id);
    if (!isParticipant) {
      return reply.code(403).send({ error: 'Вы не состоите в этой комнате' });
    }

    const parsed = dateVoteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Некорректный вариант даты' });
    }

    const option = db
      .prepare('SELECT id FROM room_date_options WHERE id = ? AND room_id = ?')
      .get(parsed.data.optionId, room.id) as { id: number } | undefined;
    if (!option) {
      return reply.code(404).send({ error: 'Вариант даты не найден' });
    }

    const existingVote = db
      .prepare('SELECT 1 FROM room_date_votes WHERE option_id = ? AND user_id = ?')
      .get(option.id, user.id);

    if (existingVote) {
      db.prepare('DELETE FROM room_date_votes WHERE option_id = ? AND user_id = ?').run(
        option.id,
        user.id
      );
      return { voted: false };
    }

    db.prepare('INSERT INTO room_date_votes (option_id, room_id, user_id) VALUES (?, ?, ?)').run(
      option.id,
      room.id,
      user.id
    );
    return { voted: true };
  });

  if (config.devAuthBypass) {
    app.post('/api/dev/rooms/:id/seed-demo', async (request, reply) => {
      const user = auth(request, reply);
      if (!user) return;
      const { id } = request.params as { id: string };
      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
      if (!room || room.status !== 'lobby') {
        return reply.code(400).send({ error: 'Комната недоступна для добавления демо-участников' });
      }

      const demoWishlists: Record<number, { want: string; avoid: string }> = {
        1002: {
          want: 'Хороший зерновой кофе, термокружка или настольная игра',
          avoid: 'Сладкое и сувенирные магниты',
        },
        1003: {
          want: 'Тёплый плед, ароматическая свеча с запахом хвои, книга по дизайну',
          avoid: 'Косметику',
        },
        1004: {
          want: 'Механический конструктор, набор специй для глинтвейна, умная лампочка',
          avoid: 'Одежду (сложно угадать размер)',
        },
      };

      const tx = db.transaction(() => {
        for (const demo of DEV_USERS) {
          upsertUser(db, demo);
          db.prepare('INSERT OR IGNORE INTO participants (room_id, user_id) VALUES (?, ?)').run(
            room.id,
            demo.id
          );
          const wish = demoWishlists[demo.id];
          if (wish) {
            db.prepare(
              `
              UPDATE participants
              SET wishlist_want = CASE WHEN wishlist_want = '' THEN ? ELSE wishlist_want END,
                  wishlist_avoid = CASE WHEN wishlist_avoid = '' THEN ? ELSE wishlist_avoid END
              WHERE room_id = ? AND user_id = ?
            `
            ).run(wish.want, wish.avoid, room.id, demo.id);
          }
        }
      });
      tx();

      return { ok: true };
    });
  }
}
