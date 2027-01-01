import type { LogEntry } from '../types';

/** cyrb53: a fast 53-bit checksum. It catches edits; it is not a cryptographic signature. */
function checksum(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
}

type Content = Omit<LogEntry, 'sum'>;
const sumOf = (e: Content) => checksum([e.prev, e.id, e.at, e.actor, e.level, e.text].join('|'));

/** Adds an entry whose checksum covers the previous one, so editing any entry breaks the chain. */
export function addEntry(log: LogEntry[], entry: Omit<Content, 'prev'>): LogEntry[] {
  const full = { ...entry, prev: log[log.length - 1]?.sum ?? '' };
  return [...log, { ...full, sum: sumOf(full) }];
}

/** Returns the id of the first entry that does not match its checksum, or null. */
export function firstBrokenEntry(log: LogEntry[]): number | null {
  let prev = '';
  for (const e of log) {
    if (e.prev !== prev || e.sum !== sumOf(e)) return e.id;
    prev = e.sum;
  }
  return null;
}
