import { ThreadAutoArchiveDuration } from 'discord.js';
import { CHANNELS, GUILD_ID, RANKS, ROLES, STAFF_ROLES, SUSPENSION_DAYS } from '../config.js';
import { INFRACTION_TYPES } from '../content.js';
import { rankOf, teamRoles } from '../ranks.js';
import { db, nextId, save } from '../store.js';
import { button, card, linkButton, row, swap } from '../ui.js';
import { box, can, changeRoles, code, dm, getChannel, getMember, has, HOUR, lock, stamp, tell } from '../util.js';

/** Every staff role this person has right now. */
function staffRolesOf(member) {
  const known = new Set([...STAFF_ROLES.map((k) => ROLES[k]), ...RANKS.map((r) => r.id), ...Object.values(teamRoles(member.guild))]);
  return [...member.roles.cache.keys()].filter((id) => known.has(id));
}

async function applyRoles(member, type, id) {
  const { gives = [], stripsStaff } = INFRACTION_TYPES[type];
  const removed = stripsStaff ? staffRolesOf(member) : [];
  const given = gives.map((k) => ROLES[k]);
  if (type === 'Suspend') {
    // Saved before the role is given, so a crash in between can't leave someone suspended forever.
    db.suspensions[member.id] = { id, from: Date.now(), until: db.infractions[id].until, done: false };
  } else if (stripsStaff && db.suspensions[member.id]) {
    db.suspensions[member.id].done = true;
  }
  // Remembered so a revoke can put everything back exactly as it was.
  Object.assign(db.infractions[id], { removedRoles: removed, givenRoles: given.filter((r) => !member.roles.cache.has(r)) });
  save();
  await changeRoles(member, { remove: removed, add: given }, `Infraction ${id}: ${type}`);
  return removed.length;
}

function infractionCard(id) {
  const x = db.infractions[id];
  return card({
    mentions: { users: [x.userId] },
    body: [
      `## Staff Infraction — ${x.type}${x.revokedBy ? ' (Revoked)' : ''}`,
      `**Staff Member:** <@${x.userId}>\n**Issued By:** <@${x.issuerId}>\n**Appealable:** ${x.canAppeal ? 'Yes' : 'No'}${x.until ? `\n**Ends:** ${stamp(x.until)}` : ''}`,
      `**Reason:** ${box(x.reason)}`,
      x.revokedBy && `**Revoked By:** <@${x.revokedBy}> ${stamp(x.revokedAt, 'R')}`,
      `-# Infraction ${id}`,
      '---',
      row(button(`infract:revoke:${id}`, x.revokedBy ? 'Revoked' : 'Revoke', 'red', Boolean(x.revokedBy))),
    ],
  });
}

async function infract(i) {
  if (!can(i.member, 'support', 'highRank', 'seniorHighRank')) return tell(i, 'Only the support team and above can do that.');
  const user = i.options.getUser('user', true);
  if (user.id === i.user.id) return tell(i, "You can't infract yourself.");
  if (user.bot) return tell(i, "You can't infract a bot.");
  const type = i.options.getString('type', true);
  const reason = i.options.getString('reason', true).trim();
  const canAppeal = i.options.getString('appealable', true) === 'yes';
  const { gives } = INFRACTION_TYPES[type];
  await i.deferReply({ flags: 64 });

  const member = await getMember(i.guild, user.id);
  if (gives) {
    // These change someone's roles, so you have to outrank them. The development team outranks everyone but the owner.
    const top = i.guild.ownerId === i.user.id || has(i.member, 'development');
    const targetIsDev = member && has(member, 'development');
    const outranks = top || (!targetIsDev && rankOf(i.member) > (member ? rankOf(member) : -1));
    if (!outranks || user.id === i.guild.ownerId) return tell(i, `You can only use **${type}** on people ranked below you.`);
  }

  const channel = await getChannel(i.client, CHANNELS.infractions);
  const id = nextId();
  const until = type === 'Suspend' ? Date.now() + SUSPENSION_DAYS * 24 * HOUR : undefined;
  db.infractions[id] = { userId: user.id, issuerId: i.user.id, type, reason, canAppeal, at: Date.now(), until };
  save();
  const ends = until ? `\n**Ends:** ${stamp(until)}` : '';
  const problems = [];

  const message = await channel.send(infractionCard(id));

  let done = '';
  if (gives) {
    if (!member) problems.push("they've left the server, so I couldn't change their roles");
    else {
      await applyRoles(member, type, id).then((count) => {
        done = until ? `\nThey have the suspended role until ${stamp(until)}.` : `\nI removed ${count} staff role${count === 1 ? '' : 's'}.`;
      }, (e) => problems.push(`I couldn't change their roles (${e.message}). Check that my role is above theirs`));
    }
  }

  try {
    const thread = await message.startThread({ name: 'proof', autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek });
    await thread.send({ content: `<@${i.user.id}>, please post your proof for this infraction here.`, allowedMentions: { users: [i.user.id] } });
  } catch (error) {
    problems.push(`I couldn't open the proof thread (${error.message})`);
  }

  const sent = await dm(user, card({
    body: [
      "## You've been infracted\nYou received an infraction in San Diego Roleplay.",
      `**Type:** ${type}\n**Appealable:** ${canAppeal ? 'Yes' : 'No'}${ends}`,
      `**Reason:** ${box(reason)}`,
      ...(canAppeal ? [
        'If you think this is wrong, open a ticket in our assistance channel to appeal.',
        row(linkButton(`https://discord.com/channels/${GUILD_ID}/${CHANNELS.assistance}`, 'Go to Assistance')),
      ] : []),
    ],
  }));
  if (!sent) problems.push("their DMs are closed, so I couldn't tell them");
  await tell(i, `Infraction posted: ${message.url}${done}${problems.length ? `\nHeads up: ${problems.join('; ')}.` : ''}`);
}

export const commands = { infract: (i) => lock(`rank:${i.options.getUser('user', true).id}`, () => infract(i)) };

/** Undoes what an infraction did to someone's roles. */
async function undoRoles(member, x, id) {
  const suspension = db.suspensions[x.userId];
  if (x.type === 'Suspend') {
    if (suspension?.id !== id || suspension.done) return 0; // already over, or replaced by a newer one
    await changeRoles(member, { remove: [ROLES.suspended] }, `Infraction ${id} revoked`);
    suspension.done = true;
    return 0;
  }
  let back = (x.removedRoles ?? []).filter((r) => member.guild.roles.cache.has(r));
  // If they were suspended when they were terminated, only go back to that if it hasn't run out.
  const stillSuspended = back.includes(ROLES.suspended) && suspension?.until > Date.now();
  if (!stillSuspended) back = back.filter((r) => r !== ROLES.suspended);
  // If they've been promoted back in since then, keep the rank they have now.
  if (rankOf(member) >= 0) {
    const rankRoles = new Set([...RANKS.map((r) => r.id), ...Object.values(teamRoles(member.guild))]);
    back = back.filter((r) => !rankRoles.has(r));
  }
  await changeRoles(member, { remove: x.givenRoles ?? [], add: back }, `Infraction ${id} revoked`);
  if (stillSuspended) suspension.done = false;
  return back.length;
}

async function revoke(i, id) {
  if (!can(i.member, 'highRank', 'seniorHighRank')) return tell(i, 'Only High Rank and Senior High Rank can revoke infractions.');
  const x = db.infractions[id];
  if (!x) return tell(i, "I don't have a record of this infraction.");
  if (x.revokedBy) return tell(i, 'This infraction was already revoked.');
  if (x.userId === i.user.id) return tell(i, "You can't revoke your own infraction.");
  await i.deferUpdate();
  let count = 0;
  if (INFRACTION_TYPES[x.type].gives) {
    const member = await getMember(i.guild, x.userId);
    if (!member) return tell(i, "They've left the server, so I can't give their roles back. Revoke this once they rejoin.");
    try {
      count = await undoRoles(member, x, id);
    } catch (error) {
      console.error(`Could not revoke infraction ${id}:`, error.message);
      return tell(i, `I couldn't change their roles (${error.message}), so nothing was revoked. Check that my role is above theirs.`);
    }
  }
  Object.assign(x, { revokedBy: i.user.id, revokedAt: Date.now() });
  save();
  await swap(i, infractionCard(id));
  const user = await i.client.users.fetch(x.userId).catch(() => null);
  const sent = user && await dm(user, card({
    body: [`## Your infraction was revoked\nYour ${code(x.type)} in San Diego Roleplay has been revoked.${count ? ' Your staff roles are back.' : ''}`],
  }));
  await tell(i, `Revoked.${count ? ` I gave back ${count} role${count === 1 ? '' : 's'}.` : ''}${['Warn', 'Strike'].includes(x.type) ? ' If they were given a role for it, take that off by hand.' : ''}${sent ? '' : " Their DMs are closed, so I couldn't tell them."}`);
}

export async function onButton(i, [action, id]) {
  if (action === 'revoke') await lock(`rank:${db.infractions[id]?.userId}`, () => revoke(i, id));
}

/** Takes the suspended role off anyone whose time is up. Runs every minute and when the bot starts. */
export async function endSuspensions(guild, now = Date.now()) {
  for (const userId of Object.keys(db.suspensions)) {
    await lock(`rank:${userId}`, async () => {
      const s = db.suspensions[userId];
      if (s.done || s.until > now) return;
      try {
        const member = await guild.members.fetch({ user: userId, force: true })
          .catch((e) => { if (e.code === 10007) return null; throw e; }); // 10007: they left
        if (member?.roles.cache.has(ROLES.suspended)) await changeRoles(member, { remove: [ROLES.suspended] }, 'Suspension ended');
        s.done = true;
        save();
      } catch (error) {
        console.error(`Could not end the suspension for ${userId}, trying again in a minute:`, error.message);
      }
    });
  }
}
