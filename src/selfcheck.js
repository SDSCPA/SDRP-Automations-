import { PermissionFlagsBits } from 'discord.js';
import { CHANNELS, JOIN_ROLES, RANKS, ROLES, TEAM_NAMES, TICKET_CATEGORIES } from './config.js';
import { teamRoles } from './ranks.js';

/** Looks for setup mistakes and lists them, so they show up at startup and not halfway through an application. */
export async function selfCheck(guild) {
  const problems = [];
  const me = await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.Administrator)) {
    problems.push('The bot does not have the Administrator permission. Some features may fail.');
  }
  for (const [key, id] of Object.entries({ ...CHANNELS, ...Object.fromEntries(Object.entries(TICKET_CATEGORIES).map(([k, v]) => [`${k} ticket category`, v])) })) {
    if (!await guild.channels.fetch(id).catch(() => null)) problems.push(`Channel not found: ${key} (${id})`);
  }
  const teams = teamRoles(guild);
  for (const name of TEAM_NAMES) {
    if (!teams[name]) problems.push(`No role is named "${name}", so promotions can't give it. Rename the role to match, or change the name in src/config.js.`);
  }
  const roles = [...Object.entries(ROLES), ...RANKS.map((r) => [r.name, r.id]), ...Object.entries(teams), ...JOIN_ROLES.map((id, n) => [`join role ${n + 1}`, id])];
  const given = new Set(['support', 'highRank', 'seniorHighRank', 'sessionPing', 'staffInstructor', 'staffTeam', 'staffDivider', 'staffDividerTop', 'staffBlacklist', 'terminated', 'suspended',
    'applicationReader', 'sessionManager', 'development',
    'awaitingTraining', 'modInTraining', 'inactivity1', 'inactivity2', ...JOIN_ROLES.map((_, n) => `join role ${n + 1}`), ...TEAM_NAMES, ...RANKS.map((r) => r.name)]);
  for (const [key, id] of roles) {
    const role = guild.roles.cache.get(id);
    if (!role) problems.push(`Role not found: ${key} (${id})`);
    else if (given.has(key) && me.roles.highest.comparePositionTo(role) <= 0) {
      problems.push(`The bot's role must be dragged above "${role.name.trim() || key}", or it can't give or remove it.`);
    }
  }
  const P = PermissionFlagsBits;
  for (const role of JOIN_ROLES.map((id) => guild.roles.cache.get(id)).filter(Boolean)) {
    if (role.permissions.any([P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageWebhooks, P.BanMembers, P.KickMembers, P.MentionEveryone])) {
      problems.push(`Everyone who joins gets "${role.name}", but that role has staff permissions. Turn those off in Server Settings > Roles.`);
    }
  }
  if (process.env.RAILWAY_PROJECT_ID && !process.env.RAILWAY_VOLUME_MOUNT_PATH) {
    problems.push('No Railway volume is attached, so open tickets, applications, suspensions and wave history will be lost on every redeploy. Add one with the mount path /data.');
  }
  if (!process.env.ERLC_SERVER_KEY) problems.push('No ERLC_SERVER_KEY is set, so the session panel will show N/A.');
  if (!process.env.MELONLY_API_TOKEN) problems.push('No MELONLY_API_TOKEN is set, so /wave run will not work.');
  return problems;
}
