import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDraw } from './draw.js';

test('returns null when fewer than 3 participants', () => {
  assert.equal(computeDraw([], []), null);
  assert.equal(computeDraw([1], []), null);
  assert.equal(computeDraw([1, 2], []), null);
});

test('produces valid derangement with no self-assignment', () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const assignments = computeDraw(ids, []);
  assert.ok(assignments);
  assert.equal(assignments.length, ids.length);

  const receivers = new Set<number>();
  for (const a of assignments) {
    assert.notEqual(a.giverId, a.receiverId);
    receivers.add(a.receiverId);
  }
  assert.equal(receivers.size, ids.length);
});

test('respects mutual couple exclusions', () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const exclusions = [
    { giverId: 1, receiverId: 2 },
    { giverId: 2, receiverId: 1 },
    { giverId: 3, receiverId: 4 },
    { giverId: 4, receiverId: 3 },
    { giverId: 5, receiverId: 6 },
    { giverId: 6, receiverId: 5 },
  ];

  for (let i = 0; i < 20; i += 1) {
    const assignments = computeDraw(ids, exclusions);
    assert.ok(assignments);
    for (const a of assignments) {
      assert.notEqual(a.giverId, a.receiverId);
      const isExcluded = exclusions.some(
        (ex) => ex.giverId === a.giverId && ex.receiverId === a.receiverId
      );
      assert.equal(isExcluded, false);
    }
  }
});

test('returns null when exclusions make draw impossible', () => {
  const ids = [1, 2, 3];
  // 1 cannot give to 2 or 3 -> impossible
  const exclusions = [
    { giverId: 1, receiverId: 2 },
    { giverId: 1, receiverId: 3 },
  ];
  assert.equal(computeDraw(ids, exclusions), null);
});
