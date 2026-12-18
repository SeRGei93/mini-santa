import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { getDb } from './db.js';
import { registerRoutes, type RouteNotifiers } from './routes.js';

async function createTestApp(notifiers: RouteNotifiers = {}) {
  const db = getDb(':memory:');
  const app = Fastify({ logger: false });
  await registerRoutes(app, db, notifiers);
  return { app, db };
}

function authHeader(userId: number) {
  return { 'x-dev-user-id': String(userId) };
}

test('admin endpoints: settings update (including clearing optional fields to NULL), regenerate code, wishlist edit, reset draw, transfer owner, delete room', async () => {
  const { app, db } = await createTestApp();

  // 1. User 1001 creates room
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: authHeader(1001),
    payload: {
      title: 'Новый год 2027',
      description: 'Собираемся в пятницу',
      budget: 'до 100',
      exchangeDate: '30 декабря',
    },
  });
  assert.equal(createRes.statusCode, 201);
  const { id: roomId, code: initialCode } = createRes.json() as { id: string; code: string };

  // Users 1002 and 1003 join
  for (const uid of [1002, 1003]) {
    const joinRes = await app.inject({
      method: 'POST',
      url: '/api/rooms/join',
      headers: authHeader(uid),
      payload: { code: initialCode },
    });
    assert.equal(joinRes.statusCode, 200);
  }

  // 2. Non-owner cannot PATCH, regenerate-code, edit other wishlist, transfer-owner, reset-draw, or DELETE
  const nonOwnerPatch = await app.inject({
    method: 'PATCH',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1002),
    payload: { title: 'Взлом' },
  });
  assert.equal(nonOwnerPatch.statusCode, 403);

  const nonOwnerRegen = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/regenerate-code`,
    headers: authHeader(1002),
  });
  assert.equal(nonOwnerRegen.statusCode, 403);

  const nonOwnerWish = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/participants/1003/wishlist`,
    headers: authHeader(1002),
    payload: { want: 'hack', avoid: '', links: [] },
  });
  assert.equal(nonOwnerWish.statusCode, 403);

  const nonOwnerTransfer = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/transfer-owner`,
    headers: authHeader(1002),
    payload: { newOwnerId: 1002 },
  });
  assert.equal(nonOwnerTransfer.statusCode, 403);

  const nonOwnerDelete = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1002),
  });
  assert.equal(nonOwnerDelete.statusCode, 403);

  // 3. Owner PATCH updates title and clears optional fields to NULL
  const patchRes = await app.inject({
    method: 'PATCH',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1001),
    payload: {
      title: 'Тайный Санта Офис',
      description: '',
      budget: '',
      exchangeDate: '31 декабря',
    },
  });
  assert.equal(patchRes.statusCode, 200);

  const roomRow = db
    .prepare('SELECT title, description, budget, exchange_date FROM rooms WHERE id = ?')
    .get(roomId) as {
    title: string;
    description: string | null;
    budget: string | null;
    exchange_date: string | null;
  };
  assert.equal(roomRow.title, 'Тайный Санта Офис');
  assert.equal(roomRow.description, null);
  assert.equal(roomRow.budget, null);
  assert.equal(roomRow.exchange_date, '31 декабря');

  // 4. Regenerate invite code
  const regenRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/regenerate-code`,
    headers: authHeader(1001),
  });
  assert.equal(regenRes.statusCode, 200);
  const { code: newCode, inviteUrl } = regenRes.json() as { code: string; inviteUrl: string };
  assert.equal(newCode.length, 6);
  assert.notEqual(newCode, initialCode);
  assert.ok(inviteUrl.includes(newCode));

  // Old code no longer works
  const oldCodeJoin = await app.inject({
    method: 'POST',
    url: '/api/rooms/join',
    headers: authHeader(1004),
    payload: { code: initialCode },
  });
  assert.equal(oldCodeJoin.statusCode, 404);

  // 5. Owner edits participant 1002's wishlist
  const editWishRes = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/participants/1002/wishlist`,
    headers: authHeader(1001),
    payload: {
      want: 'Тёплый шарф',
      avoid: 'Сладкое',
      links: [{ title: 'Шарф', url: 'https://example.com/scarf' }],
    },
  });
  assert.equal(editWishRes.statusCode, 200);

  // Owner sees participants' wishlists and revealed status; non-owner does not
  const ownerRoomRes = await app.inject({
    method: 'GET',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1001),
  });
  assert.equal(ownerRoomRes.statusCode, 200);
  const ownerRoom = ownerRoomRes.json();
  const p1002AsOwner = ownerRoom.participants.find(
    (p: { user: { id: number } }) => p.user.id === 1002
  );
  assert.equal(p1002AsOwner.wishlist.want, 'Тёплый шарф');
  assert.equal(p1002AsOwner.wishlist.avoid, 'Сладкое');
  assert.equal(p1002AsOwner.wishlist.links.length, 1);
  assert.equal(p1002AsOwner.revealed, false);

  const memberRoomRes = await app.inject({
    method: 'GET',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1003),
  });
  const memberRoom = memberRoomRes.json();
  const p1002AsMember = memberRoom.participants.find(
    (p: { user: { id: number } }) => p.user.id === 1002
  );
  assert.equal(p1002AsMember.wishlist, undefined);
  assert.equal(p1002AsMember.revealed, undefined);

  // 6. Run draw, reveal, send chat message, then reset draw
  const drawRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/draw`,
    headers: authHeader(1001),
  });
  assert.equal(drawRes.statusCode, 200);

  // PATCH still works in drawn state
  const patchDrawnRes = await app.inject({
    method: 'PATCH',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1001),
    payload: { budget: '150' },
  });
  assert.equal(patchDrawnRes.statusCode, 200);

  await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/reveal`,
    headers: authHeader(1002),
  });
  await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/chat/as-santa`,
    headers: authHeader(1001),
    payload: { body: 'Привет от Санты!' },
  });

  // Owner sees revealed = true for 1002
  const drawnOwnerRoom = (
    await app.inject({
      method: 'GET',
      url: `/api/rooms/${roomId}`,
      headers: authHeader(1001),
    })
  ).json();
  assert.equal(
    drawnOwnerRoom.participants.find((p: { user: { id: number } }) => p.user.id === 1002).revealed,
    true
  );

  // Reset draw
  const resetRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/reset-draw`,
    headers: authHeader(1001),
  });
  assert.equal(resetRes.statusCode, 200);

  const afterResetRoom = db.prepare('SELECT status, drawn_at FROM rooms WHERE id = ?').get(roomId) as {
    status: string;
    drawn_at: string | null;
  };
  assert.equal(afterResetRoom.status, 'lobby');
  assert.equal(afterResetRoom.drawn_at, null);
  assert.equal(
    (db.prepare('SELECT COUNT(*) as c FROM assignments WHERE room_id = ?').get(roomId) as { c: number })
      .c,
    0
  );
  assert.equal(
    (db.prepare('SELECT COUNT(*) as c FROM messages WHERE room_id = ?').get(roomId) as { c: number }).c,
    0
  );
  assert.equal(
    (
      db
        .prepare('SELECT COUNT(*) as c FROM participants WHERE room_id = ? AND revealed_at IS NOT NULL')
        .get(roomId) as { c: number }
    ).c,
    0
  );

  // Reset draw when already in lobby returns 409
  const resetAgain = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/reset-draw`,
    headers: authHeader(1001),
  });
  assert.equal(resetAgain.statusCode, 409);

  // 7. Transfer ownership to 1002
  const badTransfer = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/transfer-owner`,
    headers: authHeader(1001),
    payload: { newOwnerId: 9999 },
  });
  assert.equal(badTransfer.statusCode, 404);

  const transferRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/transfer-owner`,
    headers: authHeader(1001),
    payload: { newOwnerId: 1002 },
  });
  assert.equal(transferRes.statusCode, 200);

  // Old owner 1001 can no longer delete; new owner 1002 can delete
  const oldOwnerDelete = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1001),
  });
  assert.equal(oldOwnerDelete.statusCode, 403);

  const newOwnerDelete = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1002),
  });
  assert.equal(newOwnerDelete.statusCode, 200);

  assert.equal(db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(roomId), undefined);
  assert.equal(
    (db.prepare('SELECT COUNT(*) as c FROM participants WHERE room_id = ?').get(roomId) as { c: number })
      .c,
    0
  );

  await app.close();
});

test('room-wide group chat: post, list, delete by author/owner, forbidden for non-participants, available in lobby and drawn', async () => {
  const { app } = await createTestApp();

  const createRes = await app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: authHeader(1001),
    payload: { title: 'Чат комнаты тест' },
  });
  assert.equal(createRes.statusCode, 201);
  const { id: roomId, code } = createRes.json() as { id: string; code: string };

  for (const uid of [1002, 1003]) {
    const joinRes = await app.inject({
      method: 'POST',
      url: '/api/rooms/join',
      headers: authHeader(uid),
      payload: { code },
    });
    assert.equal(joinRes.statusCode, 200);
  }

  // Non-participant 1004 is forbidden from reading and posting
  const outsiderGet = await app.inject({
    method: 'GET',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1004),
  });
  assert.equal(outsiderGet.statusCode, 403);

  const outsiderPost = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1004),
    payload: { body: 'Пустите!' },
  });
  assert.equal(outsiderPost.statusCode, 403);

  // Empty message returns 400
  const emptyPost = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1001),
    payload: { body: '   ' },
  });
  assert.equal(emptyPost.statusCode, 400);

  // Post messages in lobby
  const msg1Res = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1001),
    payload: { body: 'Всем привет в лобби!' },
  });
  assert.equal(msg1Res.statusCode, 201);
  const msg1 = msg1Res.json() as {
    id: number;
    body: string;
    isMine: boolean;
    user: { id: number; displayName: string };
  };
  assert.equal(msg1.body, 'Всем привет в лобби!');
  assert.equal(msg1.isMine, true);
  assert.equal(msg1.user.id, 1001);

  const msg2Res = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1002),
    payload: { body: 'Привет, давайте бюджет 50 BYN!' },
  });
  assert.equal(msg2Res.statusCode, 201);
  const msg2 = msg2Res.json() as { id: number; body: string; isMine: boolean; user: { id: number } };
  assert.equal(msg2.user.id, 1002);

  // List messages as user 1002
  const listRes = await app.inject({
    method: 'GET',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1002),
  });
  assert.equal(listRes.statusCode, 200);
  const listData = listRes.json() as {
    messages: Array<{ id: number; body: string; isMine: boolean; user: { id: number } }>;
  };
  assert.equal(listData.messages.length, 2);
  assert.equal(listData.messages[0].id, msg1.id);
  assert.equal(listData.messages[0].isMine, false);
  assert.equal(listData.messages[1].id, msg2.id);
  assert.equal(listData.messages[1].isMine, true);

  // Room detail reports roomChatCount = 2
  const detailRes = await app.inject({
    method: 'GET',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1002),
  });
  assert.equal(detailRes.statusCode, 200);
  assert.equal((detailRes.json() as { roomChatCount: number }).roomChatCount, 2);

  // Non-author non-owner (1003) cannot delete msg2
  const forbiddenDel = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/room-chat/${msg2.id}`,
    headers: authHeader(1003),
  });
  assert.equal(forbiddenDel.statusCode, 403);

  // Non-participant (1004) cannot delete msg2
  const outsiderDel = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/room-chat/${msg2.id}`,
    headers: authHeader(1004),
  });
  assert.equal(outsiderDel.statusCode, 403);

  // Author (1002) can delete their own message
  const authorDel = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/room-chat/${msg2.id}`,
    headers: authHeader(1002),
  });
  assert.equal(authorDel.statusCode, 200);
  assert.deepEqual(authorDel.json(), { ok: true });

  // User 1003 posts a message, then room owner (1001) deletes it
  const msg3Res = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1003),
    payload: { body: 'Удалит организатор' },
  });
  assert.equal(msg3Res.statusCode, 201);
  const msg3 = msg3Res.json() as { id: number };

  const ownerDel = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/room-chat/${msg3.id}`,
    headers: authHeader(1001),
  });
  assert.equal(ownerDel.statusCode, 200);
  assert.deepEqual(ownerDel.json(), { ok: true });

  // Deleting already-deleted message returns 404
  const notFoundDel = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/room-chat/${msg3.id}`,
    headers: authHeader(1001),
  });
  assert.equal(notFoundDel.statusCode, 404);

  // Run draw and verify room chat still works in drawn status
  const drawRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/draw`,
    headers: authHeader(1001),
  });
  assert.equal(drawRes.statusCode, 200);

  const postDrawnRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1003),
    payload: { body: 'Ура, жеребьёвка прошла!' },
  });
  assert.equal(postDrawnRes.statusCode, 201);

  const listDrawnRes = await app.inject({
    method: 'GET',
    url: `/api/rooms/${roomId}/room-chat`,
    headers: authHeader(1001),
  });
  assert.equal(listDrawnRes.statusCode, 200);
  assert.equal((listDrawnRes.json() as { messages: unknown[] }).messages.length, 2);

  await app.close();
});

test('participant self-leave: works in lobby, clears exclusions, blocked for owner, other non-owners, and after draw', async () => {
  const { app, db } = await createTestApp();

  const createRes = await app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: authHeader(1001),
    payload: { title: 'Выход из комнаты тест' },
  });
  assert.equal(createRes.statusCode, 201);
  const { id: roomId, code } = createRes.json() as { id: string; code: string };

  for (const uid of [1002, 1003, 1004]) {
    const joinRes = await app.inject({
      method: 'POST',
      url: '/api/rooms/join',
      headers: authHeader(uid),
      payload: { code },
    });
    assert.equal(joinRes.statusCode, 200);
  }

  // Add mutual exclusion involving 1004
  const exclRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/exclusions`,
    headers: authHeader(1001),
    payload: { giverId: 1002, receiverId: 1004, mutual: true },
  });
  assert.equal(exclRes.statusCode, 200);
  assert.equal(
    (db.prepare('SELECT COUNT(*) as c FROM exclusions WHERE room_id = ?').get(roomId) as { c: number }).c,
    2
  );

  // Non-owner 1002 cannot remove 1003
  const kickOther = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/participants/1003`,
    headers: authHeader(1002),
  });
  assert.equal(kickOther.statusCode, 403);

  // Owner 1001 cannot leave themselves
  const ownerLeave = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/participants/1001`,
    headers: authHeader(1001),
  });
  assert.equal(ownerLeave.statusCode, 400);

  // Non-owner 1004 leaves themselves in lobby
  const selfLeave = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/participants/1004`,
    headers: authHeader(1004),
  });
  assert.equal(selfLeave.statusCode, 200);
  assert.deepEqual(selfLeave.json(), { ok: true });

  // Exclusions involving 1004 were cleaned up
  assert.equal(
    (db.prepare('SELECT COUNT(*) as c FROM exclusions WHERE room_id = ?').get(roomId) as { c: number }).c,
    0
  );

  // 1004 no longer has access to the room
  const roomAfterLeave = await app.inject({
    method: 'GET',
    url: `/api/rooms/${roomId}`,
    headers: authHeader(1004),
  });
  assert.equal(roomAfterLeave.statusCode, 403);

  // Run draw with remaining 3 participants (1001, 1002, 1003)
  const drawRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/draw`,
    headers: authHeader(1001),
  });
  assert.equal(drawRes.statusCode, 200);

  // After draw, 1002 cannot leave
  const leaveAfterDraw = await app.inject({
    method: 'DELETE',
    url: `/api/rooms/${roomId}/participants/1002`,
    headers: authHeader(1002),
  });
  assert.equal(leaveAfterDraw.statusCode, 409);

  await app.close();
});

test('date poll: create with pollDates, multi-choice vote toggle, visible progress & voters, owner-only PUT preserves votes on unchanged labels', async () => {
  const { app } = await createTestApp();

  // 1. Create room with initial pollDates (including whitespace & blank entry)
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: authHeader(1001),
    payload: {
      title: 'Голосование за дату тест',
      pollDates: [' 25 декабря ', '', '27 декабря', '30 декабря'],
    },
  });
  assert.equal(createRes.statusCode, 201);
  const { id: roomId, code } = createRes.json() as { id: string; code: string };

  // Create a second room to verify cross-room optionId isolation
  const otherRoomRes = await app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: authHeader(1001),
    payload: { title: 'Другая комната', pollDates: ['1 января'] },
  });
  const { id: otherRoomId } = otherRoomRes.json() as { id: string };
  const otherRoomDetail = (
    await app.inject({
      method: 'GET',
      url: `/api/rooms/${otherRoomId}`,
      headers: authHeader(1001),
    })
  ).json() as { datePoll: { options: Array<{ id: number; label: string }> } };
  const foreignOptionId = otherRoomDetail.datePoll.options[0].id;

  // Users 1002 and 1003 join roomId (total 3 participants)
  for (const uid of [1002, 1003]) {
    const joinRes = await app.inject({
      method: 'POST',
      url: '/api/rooms/join',
      headers: authHeader(uid),
      payload: { code },
    });
    assert.equal(joinRes.statusCode, 200);
  }

  // Verify initial options in GET /api/rooms/:id
  const initialDetail = (
    await app.inject({
      method: 'GET',
      url: `/api/rooms/${roomId}`,
      headers: authHeader(1001),
    })
  ).json() as {
    datePoll: {
      options: Array<{
        id: number;
        label: string;
        voteCount: number;
        percent: number;
        votedByMe: boolean;
        voters: Array<{ id: number }>;
      }>;
      totalParticipants: number;
      totalVoters: number;
    };
  };

  assert.equal(initialDetail.datePoll.totalParticipants, 3);
  assert.equal(initialDetail.datePoll.totalVoters, 0);
  assert.deepEqual(
    initialDetail.datePoll.options.map((o) => o.label),
    ['25 декабря', '27 декабря', '30 декабря']
  );

  const [opt1, opt2, opt3] = initialDetail.datePoll.options;

  // 2. Non-owner cannot PUT /date-poll
  const nonOwnerPut = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/date-poll`,
    headers: authHeader(1002),
    payload: { options: ['31 декабря'] },
  });
  assert.equal(nonOwnerPut.statusCode, 403);

  // 3. Non-participant (1004) cannot vote
  const outsiderVote = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/date-poll/vote`,
    headers: authHeader(1004),
    payload: { optionId: opt1.id },
  });
  assert.equal(outsiderVote.statusCode, 403);

  // Voting for an option from another room returns 404
  const foreignVote = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/date-poll/vote`,
    headers: authHeader(1001),
    payload: { optionId: foreignOptionId },
  });
  assert.equal(foreignVote.statusCode, 404);

  // 4. Multi-choice voting: 1001 votes for opt1 and opt2; 1002 votes for opt2 and opt3
  const v1 = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/date-poll/vote`,
    headers: authHeader(1001),
    payload: { optionId: opt1.id },
  });
  assert.equal(v1.statusCode, 200);
  assert.deepEqual(v1.json(), { voted: true });

  const v2 = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/date-poll/vote`,
    headers: authHeader(1001),
    payload: { optionId: opt2.id },
  });
  assert.equal(v2.statusCode, 200);
  assert.deepEqual(v2.json(), { voted: true });

  await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/date-poll/vote`,
    headers: authHeader(1002),
    payload: { optionId: opt2.id },
  });
  await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/date-poll/vote`,
    headers: authHeader(1002),
    payload: { optionId: opt3.id },
  });

  // Toggle off 1001's vote on opt1
  const toggleOff = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/date-poll/vote`,
    headers: authHeader(1001),
    payload: { optionId: opt1.id },
  });
  assert.equal(toggleOff.statusCode, 200);
  assert.deepEqual(toggleOff.json(), { voted: false });

  // Check GET /api/rooms/:id as user 1001
  const afterVotes = (
    await app.inject({
      method: 'GET',
      url: `/api/rooms/${roomId}`,
      headers: authHeader(1001),
    })
  ).json() as typeof initialDetail;

  assert.equal(afterVotes.datePoll.totalParticipants, 3);
  assert.equal(afterVotes.datePoll.totalVoters, 2); // 1001 and 1002
  const [a1, a2, a3] = afterVotes.datePoll.options;
  assert.equal(a1.voteCount, 0);
  assert.equal(a1.percent, 0);
  assert.equal(a1.votedByMe, false);

  assert.equal(a2.voteCount, 2);
  assert.equal(a2.percent, 67); // Math.round(2/3 * 100)
  assert.equal(a2.votedByMe, true);
  assert.deepEqual(
    a2.voters.map((u) => u.id).sort((x, y) => x - y),
    [1001, 1002]
  );

  assert.equal(a3.voteCount, 1);
  assert.equal(a3.percent, 33);
  assert.equal(a3.votedByMe, false);
  assert.deepEqual(
    a3.voters.map((u) => u.id),
    [1002]
  );

  // 5. Owner updates options: keeps '27 декабря' (must preserve its 2 votes & ID), removes '25 декабря' & '30 декабря', adds '29 декабря'
  const putRes = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/date-poll`,
    headers: authHeader(1001),
    payload: {
      options: ['29 декабря', '27 декабря'],
    },
  });
  assert.equal(putRes.statusCode, 200);
  assert.deepEqual(putRes.json(), { ok: true });

  const afterPut = (
    await app.inject({
      method: 'GET',
      url: `/api/rooms/${roomId}`,
      headers: authHeader(1001),
    })
  ).json() as typeof initialDetail;

  assert.deepEqual(
    afterPut.datePoll.options.map((o) => o.label),
    ['29 декабря', '27 декабря']
  );
  assert.equal(afterPut.datePoll.options[0].voteCount, 0);
  assert.equal(afterPut.datePoll.options[1].id, opt2.id);
  assert.equal(afterPut.datePoll.options[1].voteCount, 2);
  assert.equal(afterPut.datePoll.totalVoters, 2);

  await app.close();
});

test('wishlist lock after draw: empty wishlist can be filled once and notifies Santa, filled wishlist is locked until reset', async () => {
  const wishlistNotifications: Array<{ roomId: string; santaUserId: number }> = [];
  const { app, db } = await createTestApp({
    notifyWishlistFilled: async (room, santaUserId) => {
      wishlistNotifications.push({ roomId: room.id, santaUserId });
    },
  });

  // 1. Create room and join 3 more participants (1001..1004)
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: authHeader(1001),
    payload: { title: 'Тест вишлиста после жеребьёвки' },
  });
  assert.equal(createRes.statusCode, 201);
  const { id: roomId, code } = createRes.json() as { id: string; code: string };

  for (const uid of [1002, 1003, 1004]) {
    const joinRes = await app.inject({
      method: 'POST',
      url: '/api/rooms/join',
      headers: authHeader(uid),
      payload: { code },
    });
    assert.equal(joinRes.statusCode, 200);
  }

  // Create a second room to check non-participant -> 403 (using valid DEV_USER 1004)
  const otherRoomRes = await app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: authHeader(1001),
    payload: { title: 'Закрытая комната' },
  });
  assert.equal(otherRoomRes.statusCode, 201);
  const { id: otherRoomId } = otherRoomRes.json() as { id: string };

  // Nonexistent room -> 404, non-participant -> 403
  const missingRoomRes = await app.inject({
    method: 'PUT',
    url: '/api/rooms/no-such-room/wishlist',
    headers: authHeader(1001),
    payload: { want: 'Книга', avoid: '', links: [] },
  });
  assert.equal(missingRoomRes.statusCode, 404);

  const outsiderRes = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${otherRoomId}/wishlist`,
    headers: authHeader(1004),
    payload: { want: 'Книга', avoid: '', links: [] },
  });
  assert.equal(outsiderRes.statusCode, 403);

  // In lobby: participant can fill, edit, clear, and refill freely with no notifications
  const lobbyFill1 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1001),
    payload: { want: 'Кофе', avoid: '', links: [] },
  });
  assert.equal(lobbyFill1.statusCode, 200);

  const lobbyClear = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1001),
    payload: { want: '', avoid: '', links: [] },
  });
  assert.equal(lobbyClear.statusCode, 200);

  const lobbyRefill = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1001),
    payload: { want: 'Чай', avoid: 'Сладкое', links: [] },
  });
  assert.equal(lobbyRefill.statusCode, 200);

  const lobbyDetail1001 = (
    await app.inject({
      method: 'GET',
      url: `/api/rooms/${roomId}`,
      headers: authHeader(1001),
    })
  ).json() as { canEditWishlist: boolean };
  assert.equal(lobbyDetail1001.canEditWishlist, true);

  // 1003 fills only links before draw
  const lobbyLinks1003 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1003),
    payload: {
      want: '',
      avoid: '',
      links: [{ title: 'Кружка', url: 'https://example.com/mug' }],
    },
  });
  assert.equal(lobbyLinks1003.statusCode, 200);
  assert.equal(wishlistNotifications.length, 0);

  // 2. Run draw (1001 filled want, 1002 empty, 1003 filled links, 1004 empty)
  const drawRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/draw`,
    headers: authHeader(1001),
  });
  assert.equal(drawRes.statusCode, 200);

  const getCanEdit = async (uid: number) =>
    (
      (
        await app.inject({
          method: 'GET',
          url: `/api/rooms/${roomId}`,
          headers: authHeader(uid),
        })
      ).json() as { canEditWishlist: boolean }
    ).canEditWishlist;

  assert.equal(await getCanEdit(1001), false);
  assert.equal(await getCanEdit(1002), true);
  assert.equal(await getCanEdit(1003), false);
  assert.equal(await getCanEdit(1004), true);

  // Filled wishlists (1001 and 1003) are locked -> 409, DB unchanged, no notification
  const lock1001 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1001),
    payload: { want: 'Новое желание', avoid: '', links: [] },
  });
  assert.equal(lock1001.statusCode, 409);

  const lock1003 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1003),
    payload: { want: 'Добавка', avoid: '', links: [] },
  });
  assert.equal(lock1003.statusCode, 409);

  const row1001 = db
    .prepare('SELECT wishlist_want FROM participants WHERE room_id = ? AND user_id = ?')
    .get(roomId, 1001) as { wishlist_want: string };
  assert.equal(row1001.wishlist_want, 'Чай');
  assert.equal(wishlistNotifications.length, 0);

  // Empty wishlist (1002) submitting whitespace-only -> 400, still editable, no notification
  const emptySave1002 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1002),
    payload: { want: '   ', avoid: '  ', links: [] },
  });
  assert.equal(emptySave1002.statusCode, 400);
  assert.equal(await getCanEdit(1002), true);
  assert.equal(wishlistNotifications.length, 0);

  // Empty wishlist (1002) fills once -> 200, locked afterwards, Santa sees it and gets notified once
  const santaOf1002 = (
    db
      .prepare('SELECT giver_id FROM assignments WHERE room_id = ? AND receiver_id = ?')
      .get(roomId, 1002) as { giver_id: number }
  ).giver_id;

  const fill1002 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1002),
    payload: { want: 'Тёплый плед', avoid: 'Сладкое', links: [] },
  });
  assert.equal(fill1002.statusCode, 200);
  assert.equal(await getCanEdit(1002), false);

  const santaView = (
    await app.inject({
      method: 'GET',
      url: `/api/rooms/${roomId}`,
      headers: authHeader(santaOf1002),
    })
  ).json() as { recipient: { user: { id: number }; wishlist: { want: string; avoid: string } } };
  assert.equal(santaView.recipient.user.id, 1002);
  assert.equal(santaView.recipient.wishlist.want, 'Тёплый плед');
  assert.equal(santaView.recipient.wishlist.avoid, 'Сладкое');
  assert.deepEqual(wishlistNotifications, [{ roomId, santaUserId: santaOf1002 }]);

  // 1002 cannot edit a second time -> 409, no duplicate notification
  const secondEdit1002 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1002),
    payload: { want: 'Другой плед', avoid: '', links: [] },
  });
  assert.equal(secondEdit1002.statusCode, 409);
  assert.equal(wishlistNotifications.length, 1);

  // Admin fills 1004's empty wishlist -> 200, notifies santaOf1004 once
  const santaOf1004 = (
    db
      .prepare('SELECT giver_id FROM assignments WHERE room_id = ? AND receiver_id = ?')
      .get(roomId, 1004) as { giver_id: number }
  ).giver_id;

  const adminFill1004 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/participants/1004/wishlist`,
    headers: authHeader(1001),
    payload: { want: 'Настольная игра', avoid: '', links: [] },
  });
  assert.equal(adminFill1004.statusCode, 200);
  assert.deepEqual(wishlistNotifications, [
    { roomId, santaUserId: santaOf1002 },
    { roomId, santaUserId: santaOf1004 },
  ]);

  // Admin editing already-filled 1001 succeeds -> 200, does NOT fire notification
  const adminEdit1001 = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/participants/1001/wishlist`,
    headers: authHeader(1001),
    payload: { want: 'Улун', avoid: 'Сладкое', links: [] },
  });
  assert.equal(adminEdit1001.statusCode, 200);
  assert.equal(wishlistNotifications.length, 2);

  // 3. After reset-draw, wishlists become editable again in lobby
  const resetRes = await app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/reset-draw`,
    headers: authHeader(1001),
  });
  assert.equal(resetRes.statusCode, 200);

  assert.equal(await getCanEdit(1001), true);
  assert.equal(await getCanEdit(1002), true);

  const editAfterReset = await app.inject({
    method: 'PUT',
    url: `/api/rooms/${roomId}/wishlist`,
    headers: authHeader(1002),
    payload: { want: 'Книга', avoid: '', links: [] },
  });
  assert.equal(editAfterReset.statusCode, 200);
  assert.equal(wishlistNotifications.length, 2);

  await app.close();
});
