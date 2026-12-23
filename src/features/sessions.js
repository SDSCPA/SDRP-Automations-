import { ROLES, SESSION_REFRESH_SECONDS } from '../config.js';
import { db, save } from '../store.js';
import { button, card, lightEdit, row } from '../ui.js';
import { code, has, lock, quote, roleTag, stamp, tell, UserError } from '../util.js';

let live = null;      // last good answer from ERLC
let lastError = '';
const owners = new Map();

const api = () => process.env.ERLC_API_BASE || 'https://api.erlc.gg/v2';
const robloxApi = () => process.env.ROBLOX_API_BASE || 'https://users.roblox.com/v1';

async function ownerName(id) {
  if (!owners.has(id)) {
    const res = await fetch(`${robloxApi()}/users/${id}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res?.ok) return String(id);
    owners.set(id, (await res.json()).name);
  }
  return owners.get(id);
}

async function fetchLive() {
  if (!process.env.ERLC_SERVER_KEY) return;
  try {
    const res = await fetch(`${api()}/server?Players=true&Queue=true`, {
      headers: { 'server-key': process.env.ERLC_SERVER_KEY }, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(res.status === 403 ? 'ERLC rejected the server key (403)' : `ERLC answered with error ${res.status}`);
    const s = await res.json();
    live = {
      name: s.Name, owner: await ownerName(s.OwnerId), code: s.JoinKey,
      players: `${s.CurrentPlayers}/${s.MaxPlayers}`,
      staff: (s.Players ?? []).filter((p) => p.Permission !== 'Normal').length,
      queue: (s.Queue ?? []).length, at: Date.now(),
    };
    if (lastError) console.log('ERLC numbers are back.');
    lastError = '';
  } catch (error) {
    if (error.message !== lastError) console.error('Session panel:', error.message);
    lastError = error.message;
  }
}

export function panel() {
  const v = (key) => code(live?.[key] ?? 'N/A');
  return card({
    banner: 'session',
    body: [
      quote(`Our sessions are run by our **Session Managers**. There's no set schedule, so sessions start whenever the team is available. Click **Session Notifier** to be pinged when one does.\n**Last Updated:** ${live ? stamp(live.at, 'R') : 'waiting for live data'}`),
      quote(`**Server Name:** ${v('name')}\n**Server Owner:** ${v('owner')}\n**Server Code:** ${v('code')}`),
      quote(`**In-game Players:** ${v('players')}\n**Currently Moderating:** ${v('staff')}\n**In-Queue Players:** ${v('queue')}`),
      '---',
      row(
        button('session:notify', 'Session Notifier'),
        button('session:status', db.session.online ? 'Session Online' : 'Session Offline', db.session.online ? 'green' : 'gray', true),
      ),
    ],
  });
}

async function panelChannel(client) {
  return db.session.channelId ? client.channels.fetch(db.session.channelId).catch(() => null) : null;
}

export function refresh(client) {
  return lock('session-panel', async () => {
    if (!db.session.messageId) return;
    await fetchLive();
    const channel = await panelChannel(client);
    if (!channel) return;
    try {
      await lightEdit(channel.messages.resolve(db.session.messageId) ?? await channel.messages.fetch(db.session.messageId), panel());
    } catch (error) {
      if (error.code !== 10008) return console.error('Could not update the session panel:', error.message);
      delete db.session.messageId; // someone deleted the panel
      save();
    }
  });
}

export function startLoop(client) {
  refresh(client);
  return setInterval(() => refresh(client), SESSION_REFRESH_SECONDS * 1000);
}

/** Posts the panel and removes the old one, since only one can stay live. */
export async function postPanel(channel) {
  await fetchLive();
  const message = await channel.send(panel());
  const { channelId, messageId } = db.session;
  Object.assign(db.session, { channelId: channel.id, messageId: message.id });
  save();
  if (messageId) {
    const old = await channel.client.channels.fetch(channelId).catch(() => null);
    await old?.messages.delete(messageId).catch(() => {});
  }
}

function setSession(i, online) {
  return lock('session-toggle', async () => {
    if (!has(i.member, 'sessionManager')) return tell(i, 'Only session managers can do that.');
    if (db.session.online === online) return tell(i, online ? 'A session is already running.' : 'There is no session running.');
    await i.deferReply({ flags: 64 });
    const channel = await panelChannel(i.client);
    if (!channel) throw new UserError('Post the session panel first with `/session panel`.');
    if (online) {
      const ping = await channel.send({
        content: `${roleTag('sessionPing')} A session has started! Hosted by <@${i.user.id}>.`,
        allowedMentions: { roles: [ROLES.sessionPing] },
      });
      db.session.pingId = ping.id;
    } else if (db.session.pingId) {
      await channel.messages.edit(db.session.pingId, { content: `This session ended ${stamp(Date.now(), 'R')}. Thanks for playing!`, allowedMentions: { parse: [] } }).catch(() => {});
      delete db.session.pingId;
    }
    db.session.online = online;
    save();
    await refresh(i.client);
    await tell(i, online ? 'Session started, and the notification role was pinged.' : 'Session ended.');
  });
}

export const commands = {
  'session start': (i) => setSession(i, true),
  'session end': (i) => setSession(i, false),
};

export async function onButton(i, [action]) {
  if (action !== 'notify') return;
  await i.deferReply({ flags: 64 });
  const on = i.member.roles.cache.has(ROLES.sessionPing);
  await i.member.roles[on ? 'remove' : 'add'](ROLES.sessionPing);
  await tell(i, on ? "Session notifications are off. I've removed the role." : "Session notifications are on. You'll be pinged when a session starts.");
}
