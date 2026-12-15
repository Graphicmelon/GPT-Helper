import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteSequential, createCountdown } from '../src/core.js';
import { ChatGPTClient } from '../src/api.js';
test('delete deduplicates exact selection, stops after first failure and never retries', async () => {
  const calls = [];
  const result = await deleteSequential(['one','one','two','three'], async id => { calls.push(id); if (id === 'two') throw new Error('network'); }, { pause: async () => {} });
  assert.deepEqual(calls, ['one','two']); assert.deepEqual(result.remaining, ['two','three']); assert.equal(result.results[0].ok, true);
});
test('cancellation leaves not-yet-started deletions untouched', async () => {
  const control = new AbortController(), calls = [];
  const result = await deleteSequential(['one','two'], async id => { calls.push(id); control.abort(); }, { signal: control.signal, pause: async () => {} });
  assert.deepEqual(calls, ['one']); assert.deepEqual(result.remaining, ['two']);
});
test('client uses session token only for ChatGPT requests and exact delete payload', async () => {
  const calls = [];
  const api = new ChatGPTClient(async (url, opts) => { calls.push({ url, opts }); return Response.json(url.includes('/session') ? { accessToken: 'test-token' } : { success: true }); });
  await api.remove('id-1'); assert.equal(calls[1].url, '/backend-api/conversation/id-1');
  assert.equal(calls[1].opts.body, '{"is_visible":false}'); assert.equal(calls[1].opts.headers.Authorization, 'Bearer test-token');
});
test('client refuses to report ambiguous deletion success or malformed list as success', async () => {
  const api = new ChatGPTClient(async url => Response.json(url.includes('/session') ? { accessToken:'test' } : {}));
  await assert.rejects(api.remove('id'), /未明确确认/); await assert.rejects(api.list(), /格式/);
});

test('countdown stays compact and never grows when later requests slow down', () => {
  const time = createCountdown(420);
  assert.equal(time(9, 6000, 0), '1:05');
  assert.equal(time(9, 6000, 7000), '0:58');
  assert.equal(time(9, 6000, 9000), '0:57');
  assert.equal(time(8, 7000, 0), '0:57');
  assert.equal(time(8, 7000, 4000), '0:54');
  assert.equal(time(7, 12000, 0), '0:54');
  assert.equal(time(0, 12000, 0), '');
});
test('a fresh countdown resets the cap and hides an overdue final estimate', () => {
  const time = createCountdown(0);
  assert.equal(time(1, 7000, 0), '0:08');
  assert.equal(time(1, 7000, 7700), '');
  assert.equal(createCountdown(420)(1, 7000, 0), '0:09');
  assert.equal(createCountdown(0)(500, 6500, 0), '1:00:00');
});
