import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feeBreakdown } from '../src/fee-math.mjs';

test('2% creator tax on $10,000 volume (Clanker v5)', () => {
  const f = feeBreakdown(10000, 200);
  assert.equal(f.creator, 150);
  assert.equal(f.clanker, 50);
  assert.equal(f.traderTotal, 200);
});

test('10% creator tax: Clanker share capped at 1%', () => {
  const f = feeBreakdown(10000, 1000);
  assert.equal(f.creator, 900);
  assert.equal(f.clanker, 100);
});

test('rejects tax outside 1-10%', () => {
  assert.throws(() => feeBreakdown(10000, 0));
  assert.throws(() => feeBreakdown(10000, 1100));
});
