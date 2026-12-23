import { db, save } from './store.js';
import { HOUR, UserError } from './util.js';

const base = () => process.env.MELONLY_API_BASE || 'https://api.melonly.com/api/v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path, attempt = 0) {
  if (!process.env.MELONLY_API_TOKEN) throw new UserError('Add your Melonly API token as `MELONLY_API_TOKEN` and restart me first.');
  const res = await fetch(base() + path, {
    headers: { Authorization: `Bearer ${process.env.MELONLY_API_TOKEN}` }, signal: AbortSignal.timeout(20_000),
  }).catch((e) => { throw new UserError(`I couldn't reach Melonly (${e.message}). Try again in a minute.`); });
  if (res.status === 404) return null;
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after')) || 5;
    if (wait > 90 || attempt >= 5) throw new UserError('Melonly says this server is out of API requests. Servers without Melonly Plus only get 100 a month.');
    await sleep(wait * 1000);
    return get(path, attempt + 1);
  }
  if (res.status === 401 || res.status === 403) throw new UserError("Melonly didn't accept the API token. Create a new one in Settings > Server API Tokens.");
  if (!res.ok) throw new UserError(`Melonly answered with error ${res.status}. Try again in a minute.`);
  return res.json();
}

/** Reads a list newest-first, and stops once everything on a page is older than needed. */
async function list(path, since) {
  const all = [];
  for (let page = 1; ; page++) {
    const body = await get(`${path}?page=${page}&pageSize=100&orderBy=createdAt&sort=desc`);
    if (!Array.isArray(body?.data)) throw new UserError("Melonly's answer wasn't in the format I expected.");
    all.push(...body.data);
    if (page >= body.totalPages || !body.data.length || body.data.at(-1).createdAt < since) return all;
  }
}

/** Time worked inside the wave, without breaks. All times are in milliseconds. */
export function workedMs(shift, start, end) {
  const overlap = (a, b) => Math.max(0, Math.min(b ?? end, end) - Math.max(a, start));
  const breaks = (shift.breakTimestamps ?? []).reduce((sum, b) => sum + overlap(b.startedAt, b.endedAt ?? shift.endedAt), 0);
  return Math.max(0, overlap(shift.createdAt, shift.endedAt) - breaks);
}

export function onLeave(loa, start, end) {
  const ACTIVE = 0, ENDED = 2, EXPIRED = 4;
  if (![ACTIVE, ENDED, EXPIRED].includes(loa.status)) return false;
  const from = loa.startedAt ?? loa.startAt ?? loa.reviewedAt ?? loa.createdAt;
  const to = loa.status === ACTIVE ? Infinity : (loa.endedAt ?? loa.expiredAt ?? loa.endAt ?? 0);
  return from < end && to > start;
}

async function discordId(memberId) {
  if (db.melonlyIds[memberId]) return db.melonlyIds[memberId];
  const body = await get(`/server/members/${encodeURIComponent(memberId)}/discord`);
  const data = body?.data;
  const id = typeof data === 'object' && data
    ? data.discordId ?? Object.values(data).find((v) => typeof v === 'string' && /^\d{17,20}$/.test(v) && v !== memberId)
    : data;
  if (!id) return null;
  db.melonlyIds[memberId] = String(id);
  save();
  return String(id);
}

/** Everyone's shift time and leave for one wave, by Discord ID. */
export async function waveActivity(start, end) {
  const shifts = await list('/server/shifts', start - 24 * HOUR);
  const loas = (await list('/server/loas', start - 180 * 24 * HOUR)).filter((l) => onLeave(l, start, end));

  const byMember = new Map();
  for (const s of shifts) {
    const ms = workedMs(s, start, end);
    if (ms > 0) byMember.set(s.memberId, (byMember.get(s.memberId) ?? 0) + ms);
  }
  const worked = new Map();
  const unmatched = [];
  for (const [memberId, ms] of byMember) {
    const id = await discordId(memberId);
    if (id) worked.set(id, ms);
    else unmatched.push({ memberId, ms });
  }
  const leave = new Set();
  for (const loa of loas) {
    const id = await discordId(loa.memberId);
    if (id) leave.add(id);
  }
  return { worked, leave, unmatched };
}
