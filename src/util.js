import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import { ROLES } from './config.js';

export const MINUTE = 60_000;
export const HOUR = 3_600_000;

export const has = (member, ...keys) => keys.some((k) => member.roles.cache.has(ROLES[k]));
/** Like has(), but for permission checks: the development team is always allowed. */
export const can = (member, ...keys) => has(member, 'development', ...keys);
export const roleTag = (key) => `<@&${ROLES[key]}>`;
export const stamp = (ms, style = 'f') => `<t:${Math.floor(ms / 1000)}:${style}>`;
export const quote = (text) => String(text).split('\n').map((l) => `> ${l}`).join('\n');
export const code = (text) => `\`${String(text).replaceAll('`', "'")}\``;

/** Puts typed text, like a reason, in a gray text box. Each line gets its own box so line breaks survive. */
export const box = (text) => String(text).split('\n').map((l) => l.trim()).filter(Boolean).map(code).join('\n');

export function duration(ms) {
  const m = Math.floor(ms / MINUTE);
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Private reply that works whether or not the interaction was already answered. */
export async function tell(i, content) {
  const body = { content, allowedMentions: { parse: [] } };
  // ephemeral is only set after deferReply. After deferUpdate it's null, and an edit there would overwrite the public post.
  if (i.deferred && !i.replied && i.ephemeral !== null) return i.editReply(body);
  if (i.deferred || i.replied) return i.followUp({ ...body, flags: MessageFlags.Ephemeral });
  return i.reply({ ...body, flags: MessageFlags.Ephemeral });
}

/** Runs tasks with the same key one after another, so double clicks can't run twice at once. */
const queues = new Map();
export function lock(key, task) {
  const run = (queues.get(key) ?? Promise.resolve()).then(task);
  const tail = run.catch(() => {});
  queues.set(key, tail);
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
  return run;
}

/** Counts sentences: chunks of 2+ words that end in . ! ? or a new line. */
export function countSentences(text) {
  return text.split(/[.!?]+(?=\s|$)|\n+/).filter((s) => (s.match(/[\p{L}\p{N}']+/gu) ?? []).length >= 2).length;
}

/** Splits text into pieces no longer than max, at line breaks or spaces when possible. */
export function splitText(text, max) {
  const out = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^[\n ]/, '');
  }
  if (rest) out.push(rest);
  return out;
}

/** Joins blocks of text into as few pages as possible, each under max characters. */
export function paginate(blocks, max = 3000, separator = '\n\n') {
  const pages = [];
  let page = '';
  for (const block of blocks.flatMap((b) => splitText(b, max))) {
    if (page && page.length + separator.length + block.length > max) { pages.push(page); page = ''; }
    page = page ? page + separator + block : block;
  }
  if (page) pages.push(page);
  return pages;
}

/** Sends a DM. Returns the message, or null if their DMs are closed. */
export async function dm(user, payload) {
  try {
    return await user.send(payload);
  } catch (error) {
    if (error.code !== 50007 && error.code !== 50278) console.error(`Could not DM ${user.id}:`, error.message);
    return null;
  }
}

export async function getChannel(client, id) {
  const channel = await client.channels.fetch(id).catch(() => null);
  if (!channel) throw new UserError(`I can't see the channel <#${id}>. Check that it exists and that I have access to it.`);
  return channel;
}

export async function getMember(guild, userId) {
  return guild.members.fetch({ user: userId, force: true }).catch(() => null);
}

/** Sets someone's full role list. Checks first that Discord will allow it, and says exactly what's wrong if not. */
export async function setRoles(member, ids, reason) {
  const { guild } = member;
  const now = new Set(member.roles.cache.keys());
  now.delete(guild.id); // @everyone is automatic and can't be set
  const next = new Set(ids);
  const changed = [...next].filter((id) => !now.has(id)).concat([...now].filter((id) => !next.has(id)));
  const names = (list) => list.map((r) => `**${r.name.trim() || r.id}**`).join(', ');

  const missing = changed.filter((id) => !guild.roles.cache.has(id));
  if (missing.length) throw new UserError(`These roles don't exist in the server anymore: ${missing.join(', ')}. Update their IDs in \`src/config.js\``);
  const me = await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new UserError('I need the Administrator or Manage Roles permission to change roles');
  const tooHigh = changed.map((id) => guild.roles.cache.get(id)).filter((r) => me.roles.highest.comparePositionTo(r) <= 0);
  if (tooHigh.length) {
    throw new UserError(`I can't change ${names(tooHigh)}, because my highest role (**${me.roles.highest.name}**) is below ${tooHigh.length === 1 ? 'it' : 'them'}. Go to Server Settings > Roles and drag my role above ${tooHigh.length === 1 ? 'it' : 'them'}, then try again`);
  }
  return member.roles.set([...next], reason);
}

/** Adds and removes roles in one update. Takes role IDs. */
export async function changeRoles(member, { add = [], remove = [] }, reason) {
  const ids = new Set(member.roles.cache.keys());
  ids.delete(member.guild.id);
  remove.forEach((id) => ids.delete(id));
  add.forEach((id) => ids.add(id));
  return setRoles(member, [...ids], reason);
}

/** An error whose message is safe and useful to show to the person who clicked. */
export class UserError extends Error {}
