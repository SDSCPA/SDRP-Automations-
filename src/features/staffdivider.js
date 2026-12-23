// Keeps the roles that go with being on staff in place, even when ranks are given by hand.
import { DEVELOPMENT_ONLY_FROM, ROLES } from '../config.js';
import { rankIndex, rankOf } from '../ranks.js';
import { changeRoles, getMember, has, lock } from '../util.js';

/** What this person's roles are missing, or null if they're fine. */
function fixesFor(member) {
  if (member.user.bot) return null;
  const add = [];
  const remove = [];
  const rank = rankOf(member);
  // Staff, and anyone accepted who is still in training.
  if ((rank >= 0 || has(member, 'staffTeam', 'modInTraining')) && !has(member, 'staffDividerTop')) add.push(ROLES.staffDividerTop);
  if (rank >= rankIndex(DEVELOPMENT_ONLY_FROM)) { // Management and higher
    if (!has(member, 'applicationReader')) add.push(ROLES.applicationReader);
    // Senior High Rank replaces High Rank. It isn't handed out here, since only the development team can give it.
    if (has(member, 'seniorHighRank') && has(member, 'highRank')) remove.push(ROLES.highRank);
  }
  return add.length || remove.length ? { add, remove } : null;
}

let lastProblem = '';

/** Fixes one person's staff roles. Returns false if Discord wouldn't allow it. */
export async function ensureStaffRoles(member) {
  if (!fixesFor(member)) return true;
  return lock(`rank:${member.id}`, async () => {
    const fresh = await getMember(member.guild, member.id); // they may have been terminated a moment ago
    const fixes = fresh && fixesFor(fresh);
    if (!fixes) return true;
    try {
      await changeRoles(fresh, fixes, 'Staff roles');
      return true;
    } catch (error) {
      if (error.message !== lastProblem) console.error('Could not update staff roles:', error.message);
      lastProblem = error.message;
      return false;
    }
  });
}

/** Runs when the bot starts, for staff whose roles are already out of date. */
export async function ensureAllStaffRoles(guild) {
  let fixed = 0;
  for (const member of (await guild.members.fetch()).values()) {
    if (fixesFor(member) && await ensureStaffRoles(member)) fixed++;
  }
  if (fixed) console.log(`Updated the staff roles of ${fixed} member${fixed === 1 ? '' : 's'}.`);
}
