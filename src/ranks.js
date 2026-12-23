import { DEVELOPMENT_ONLY_FROM, HIGH_RANK_PROMOTE_CAP, RANKS, ROLES, TEAM_NAMES, WAVE_TOP_RANK } from './config.js';
import { setRoles } from './util.js';

export const rankIndex = (name) => RANKS.findIndex((r) => r.name === name);
export const WAVE_TOP = rankIndex(WAVE_TOP_RANK);
export const HR_CAP = rankIndex(HIGH_RANK_PROMOTE_CAP);
export const DEV_FROM = rankIndex(DEVELOPMENT_ONLY_FROM);

/** Position on the ladder, or -1 for someone with no rank. */
export function rankOf(member) {
  return RANKS.findLastIndex((r) => member.roles.cache.has(r.id));
}

/** The server's team roles, as { 'Moderation Team': roleId, ... }. Any that don't exist are left out. */
export function teamRoles(guild) {
  const found = {};
  for (const role of guild.roles.cache.values()) {
    const name = TEAM_NAMES.find((n) => n.toLowerCase() === role.name.trim().toLowerCase());
    if (name) found[name] = role.id;
  }
  return found;
}

/** Works out the full role list after moving to a new rank. Every rank passed on the way counts for extra roles. */
export function rolesAfter(currentIds, from, to, teams = {}) {
  const roles = new Set(currentIds);
  for (const r of RANKS) roles.delete(r.id);
  for (const id of Object.values(teams)) roles.delete(id);
  for (let i = from + 1; i <= to; i++) {
    for (const key of RANKS[i].add ?? []) roles.add(ROLES[key]);
    for (const key of RANKS[i].remove ?? []) roles.delete(ROLES[key]);
  }
  roles.add(RANKS[to].id);
  if (teams[RANKS[to].team]) roles.add(teams[RANKS[to].team]);
  return [...roles];
}

/** hire: they aren't staff yet, so also give what training would have given them. */
export async function setRank(member, to, reason, { hire = false } = {}) {
  const ids = new Set(member.roles.cache.keys());
  ids.delete(member.guild.id);
  ids.add(ROLES.staffDividerTop); // every staff member keeps this one
  if (hire) {
    for (const key of ['awaitingTraining', 'modInTraining', 'terminated']) ids.delete(ROLES[key]);
    for (const key of ['staffTeam', 'staffDivider']) ids.add(ROLES[key]);
  }
  await setRoles(member, rolesAfter(ids, rankOf(member), to, teamRoles(member.guild)), reason);
}
