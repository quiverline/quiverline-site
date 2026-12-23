import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, ENDPOINT, CHAIN_ID } from '../src/tools.mjs';

test('catalog has twelve unique read-only tools', () => {
  assert.equal(TOOLS.length, 12);
  assert.equal(new Set(TOOLS).size, 12);
});

test('endpoint and chain are the public ones', () => {
  assert.equal(ENDPOINT, 'https://quiverline.xyz/mcp');
  assert.equal(CHAIN_ID, 8453);
});
