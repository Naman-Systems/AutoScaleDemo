import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import * as http from 'node:http';
import { server } from '../src/server';

const PORT = 3901;

before(async () => {
  await new Promise<void>((resolve) => server.listen(PORT, resolve));
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function get(path: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    http
      .get(`http://localhost:${PORT}${path}`, (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: JSON.parse(raw) });
        });
      })
      .on('error', reject);
  });
}

test('GET / returns a 200 health response', async () => {
  const { status, body } = await get('/');
  assert.equal(status, 200);
  assert.equal(body.status, 'ok');
});

test('GET /work busy-waits for roughly the requested duration', async () => {
  const start = Date.now();
  const { status, body } = await get('/work?n=50');
  const elapsed = Date.now() - start;

  assert.equal(status, 200);
  assert.equal(body.workedMs, 50);
  assert.ok(elapsed >= 50, `expected at least 50ms elapsed, got ${elapsed}`);
});

test('GET /work rejects a negative n', async () => {
  const { status, body } = await get('/work?n=-5');
  assert.equal(status, 400);
  assert.ok(body.error);
});

test('GET /metrics reports an instance id and a growing request count', async () => {
  const first = await get('/metrics');
  const second = await get('/metrics');

  assert.equal(first.status, 200);
  assert.ok(first.body.instanceId);
  assert.ok(second.body.requestCount > first.body.requestCount);
});

test('GET /missing returns 404', async () => {
  const { status } = await get('/missing');
  assert.equal(status, 404);
});
