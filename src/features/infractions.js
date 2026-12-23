import { ThreadAutoArchiveDuration } from 'discord.js';
import { CHANNELS, GUILD_ID, RANKS, ROLES, STAFF_ROLES, SUSPENSION_DAYS } from '../config.js';
import { INFRACTION_TYPES } from '../content.js';
import { rankOf, teamRoles } from '../ranks.js';
import { db, nextId, save } from '../store.js';
import { card, linkButton, row } from '../ui.js';
import { changeRoles, dm, getChannel, getMember, has, HOUR, lock, quote, stamp, tell } from '../util.js';

/** Every staff role this person has right now. */
function staffRolesOf(member) {
  const known = new Set([...STAFF_ROLES.map((k) => ROLES[k]), ...RANKS.map((r) => r.id), ...Object.values(teamRoles(member.guild))]);
  return [...member.roles.cache.keys()].filter((id) => known.has(id));
}

async function applyRoles(member, type, id) {
  const { gives = [], stripsStaff } = INFRACTION_TYPES[type];
  const removed = stripsStaff ? staffRolesOf(member) : [];
  if (gives.includes('suspended')) {
    // Saved before the role is given, so a crash in between can't leave someone suspended forever.
    db.suspensions[member.id] = { from: Date.now(), until: db.infractions[id].until, done: false };
  } else if (stripsStaff && db.suspensions[member.id]) {
    db.suspensions[member.id].done = true;
  }
  db.infractions[id].removedRoles = removed;
  save();
  await changeRoles(member, { remove: removed, add: gives.map((k) => ROLES[k]) }, `Infraction ${id}: ${type}`);
  return removed.length;
}

async function infract(i) {
  if (!has(i.member, 'support', 'highRank', 'seniorHighRank')) return tell(i, 'Only the support team and above can do that.');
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
    // These change someone's roles, so you have to outrank them.
    const outranks = i.guild.ownerId === i.user.id || rankOf(i.member) > (member ? rankOf(member) : -1);
    if (!outranks || user.id === i.guild.ownerId) return tell(i, `You can only use **${type}** on people ranked below you.`);
  }

  const channel = await getChannel(i.client, CHANNELS.infractions);
  const id = nextId();
  const until = type === 'Suspend' ? Date.now() + SUSPENSION_DAYS * 24 * HOUR : undefined;
  db.infractions[id] = { userId: user.id, issuerId: i.user.id, type, reason, canAppeal, at: Date.now(), until };
  save();
  const ends = until ? `\n**Ends:** ${stamp(until)}` : '';
  const problems = [];

  const message = await channel.send(card({
    mentions: { users: [user.id] },
    body: [
      `## Staff Infraction — ${type}`,
      `**Staff Member:** <@${user.id}>\n**Issued By:** <@${i.user.id}>\n**Appealable:** ${canAppeal ? 'Yes' : 'No'}${ends}`,
      `**Reason:**\n${quote(reason)}`,
      `-# Infraction ${id}`,
    ],
  }));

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
      `**Reason:**\n${quote(reason)}`,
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
