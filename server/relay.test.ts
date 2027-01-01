// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createRelay } from './relay.ts';

let server: Server;
let base = '';
beforeEach(async () => {
  const relay = createRelay(() => ['http://192.168.1.5:4173/']);
  server = createServer((req, res) => relay(req, res, () => {}));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => { server.close(); });

const post = async (path: string, body: unknown) => {
  const res = await fetch(base + path, { method: 'POST', body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};
const get = async (path: string) => {
  const res = await fetch(base + path);
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};
const A = 'a'.repeat(16);
const B = 'b'.repeat(16);

it('carries a request to the laptop and only its own call back to each phone', async () => {
  const { code } = (await get('/host')).body;
  expect((await get(`/phone?code=${code}&id=${A}`)).body).toEqual({ on: false });
  await post('/host', { code, hostId: 'h', claim: true, shared: { now: 1 }, calls: {} });
  expect((await post('/phone', { code, id: A, input: { node: 5 } })).status).toBe(200);
  expect((await post('/phone', { code, id: A, input: { node: 6 } })).status).toBe(409);
  const host = await post('/host', { code, hostId: 'h', shared: { now: 2 }, calls: { [A]: ['mine'] } });
  expect(host.body).toEqual({ requests: [{ id: A, input: { node: 5 } }], phones: 1 });
  expect((await get(`/phone?code=${code}&id=${A}`)).body.calls).toEqual(['mine']);
  expect((await get(`/phone?code=${code}&id=${B}`)).body.calls).toEqual([]);
});

it('refuses wrong codes, bad ids, large bodies and a second window', async () => {
  const { code } = (await get('/host')).body;
  expect((await get(`/phone?code=nope&id=${A}`)).status).toBe(403);
  expect((await get(`/phone?code=${code}&id=__proto__`)).status).toBe(400);
  await post('/host', { code, hostId: 'h', claim: true });
  expect((await post('/host', { code, hostId: 'other' })).status).toBe(409);
  expect((await post('/host', { code: 'nope', hostId: 'h' })).status).toBe(403);
  await expect(post('/phone', { code, id: A, input: 'x'.repeat(10_000) })).rejects.toThrow();
  await post('/host', { code, hostId: 'h', leave: true });
  expect((await post('/phone', { code, id: A, input: {} })).status).toBe(503);
});
