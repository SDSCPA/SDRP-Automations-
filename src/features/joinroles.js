// Gives new members their roles, and stops people from clearing a blacklist, termination or suspension by leaving.
import { JOIN_ROLES, ROLES } from '../config.js';
import { db, save } from '../store.js';
import { changeRoles, getMember, lock, MINUTE } from '../util.js';

const STICKY = ['staffBlacklist', 'terminated', 'suspended'].map((k) => ROLES[k]);

/** Remembers which of the sticky roles someone has, so they can be put back if they leave and rejoin. */
function remember(member) {
  const held = STICKY.filter((id) => member.roles.cache.has(id));
  const before = db.stickyRoles[member.id] ?? [];
  if (held.length === before.length && held.every((id) => before.includes(id))) return;
  if (held.length) db.stickyRoles[member.id] = held;
  else delete db.stickyRoles[member.id];
  save();
}

export function onMemberUpdate(member) {
  if (member.user.bot) return;
  // Waits its turn behind onJoin, so another bot giving a role first can't make it forget.
  return lock(`rank:${member.id}`, () => {
    const now = member.guild.members.cache.get(member.id);
    if (now) remember(now);
  });
}

export function onJoin(member) {
  if (member.user.bot) return;
  return lock(`rank:${member.id}`, async () => {
    const fresh = await getMember(member.guild, member.id);
    if (!fresh) return; // already left again
    const suspension = db.suspensions[member.id];
    const over = suspension && (suspension.done || suspension.until <= Date.now());
    const back = (db.stickyRoles[member.id] ?? []).filter((id) => id !== ROLES.suspended || !over);
    // Given separately, so a problem with one can't block the other.
    for (const [add, reason] of [[back, 'Rejoined the server'], [JOIN_ROLES, 'New member']]) {
      const current = member.guild.members.cache.get(member.id) ?? fresh;
      if (!add.some((id) => !current.roles.cache.has(id))) continue;
      const target = await getMember(member.guild, member.id);
      if (!target) return;
      await changeRoles(target, { add }, reason).catch((error) => console.error(`Could not give ${member.user.username} their join roles:`, error.message));
    }
  });
}

/** When the bot starts: catches anyone who joined while it was off, then notes who has a sticky role. */
export async function catchUp(guild) {
  const members = await guild.members.fetch();
  if (db.lastOnline) {
    for (const member of members.values()) {
      if (member.joinedTimestamp >= db.lastOnline - MINUTE) await onJoin(member);
    }
  }
  for (const member of members.values()) await onMemberUpdate(member);
  stillOnline();
}

export function stillOnline() {
  db.lastOnline = Date.now();
  save();
}
