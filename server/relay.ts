import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin, PreviewServer, ViteDevServer } from 'vite';

/**
 * Passes messages between the laptop running the simulation and phones on the same Wi-Fi.
 * The laptop posts what each phone may see and collects new requests; phones post a request and
 * poll for their own view. Everything is in memory and disappears when the server stops.
 */
const MAX_BODY = { host: 20_000_000, phone: 4_000 };
const MAX_WAITING = 30;
const MAX_PHONES = 60;
const HOST_TIMEOUT_MS = 6_000;
const PHONE_TIMEOUT_MS = 6_000;

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const isPhoneId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id);

function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (part: Buffer) => {
      size += part.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
      } else parts.push(part);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString('utf8')));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

export function createRelay(networkUrls: () => string[]): Connect.NextHandleFunction {
  const code = randomBytes(6).toString('hex');
  let hostId = '';
  let hostSeen = 0;
  let shared: unknown = null;
  let calls: Record<string, unknown> = {};
  let waiting: { id: string; input: unknown }[] = [];
  const phones = new Map<string, number>();

  const goodCode = (given: unknown) =>
    typeof given === 'string' && given.length === code.length && timingSafeEqual(Buffer.from(given), Buffer.from(code));
  const hostOn = () => Date.now() - hostSeen < HOST_TIMEOUT_MS;
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  /** Forgets phones that have gone, and reports whether this one may take part. */
  const admit = (id: string) => {
    const now = Date.now();
    for (const [key, seen] of phones) if (now - seen > PHONE_TIMEOUT_MS) phones.delete(key);
    if (!phones.has(id) && phones.size >= MAX_PHONES) return false;
    phones.set(id, now);
    return true;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://relay');
    const local = LOOPBACK.has(req.socket.remoteAddress ?? '');

    // The laptop's side. Only reachable from the laptop itself.
    if (url.pathname === '/host') {
      if (!local) return send(res, 403, { error: 'This computer only' });
      if (req.method === 'GET') return send(res, 200, { code, urls: networkUrls() });
      const body = (await readBody(req, MAX_BODY.host)) as Record<string, unknown>;
      if (!goodCode(body.code)) return send(res, 403, { error: 'Wrong code' });
      if (body.claim) hostId = String(body.hostId);
      if (body.hostId !== hostId) return send(res, 409, { error: 'Another window is receiving the phones' });
      hostSeen = body.leave ? 0 : Date.now();
      shared = body.shared;
      calls = (body.calls ?? {}) as Record<string, unknown>;
      const requests = waiting;
      waiting = [];
      const now = Date.now();
      return send(res, 200, { requests, phones: [...phones.values()].filter((seen) => now - seen < PHONE_TIMEOUT_MS).length });
    }

    if (url.pathname === '/phone' && req.method === 'GET') {
      const id = url.searchParams.get('id');
      if (!goodCode(url.searchParams.get('code'))) return send(res, 403, { error: 'Wrong code' });
      if (!isPhoneId(id)) return send(res, 400, { error: 'Bad id' });
      if (!admit(id)) return send(res, 503, { error: 'Full' });
      return send(res, 200, hostOn() ? { on: true, shared, calls: calls[id] ?? [] } : { on: false });
    }
    if (url.pathname === '/phone' && req.method === 'POST') {
      const body = (await readBody(req, MAX_BODY.phone)) as Record<string, unknown>;
      if (!goodCode(body.code)) return send(res, 403, { error: 'Wrong code' });
      if (!isPhoneId(body.id)) return send(res, 400, { error: 'Bad id' });
      if (!admit(body.id) || !hostOn() || waiting.length >= MAX_WAITING) return send(res, 503, { error: 'Not available' });
      if (waiting.some((w) => w.id === body.id)) return send(res, 409, { error: 'Already sent' });
      waiting.push({ id: body.id, input: body.input });
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
  };

  return (req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 400, { error: 'Bad request' });
    });
  };
}

export function phoneRelay(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use('/relay', createRelay(() => server.resolvedUrls?.network ?? []));
  };
  return { name: 'phone-relay', configureServer: attach, configurePreviewServer: attach };
}
