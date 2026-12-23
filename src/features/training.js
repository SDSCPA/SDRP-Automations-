import { CHANNELS, RANKS, ROLES, TRAINING_PASS } from '../config.js';
import { teamRoles } from '../ranks.js';
import { db, nextId, save } from '../store.js';
import { button, card, row, swap } from '../ui.js';
import { changeRoles, code, dm, getChannel, getMember, has, lock, quote, roleTag, tell } from '../util.js';

function resultCard(t, withButtons = true) {
  const passed = t.total >= TRAINING_PASS;
  const open = t.status === 'open';
  return card({
    mentions: { users: [t.traineeId] },
    body: [
      `## Training Results${t.status === 'void' ? ' (Voided)' : ''}`,
      quote(`<@${t.trainerId}> has sent the results for <@${t.traineeId}>'s training. They scored a total of ${code(`${t.total}/30`)}, which means they have **${passed ? 'passed' : 'failed'}**.`),
      quote(`**Trainee:** <@${t.traineeId}>\n**Trainer:** <@${t.trainerId}>`),
      quote(`**Driving Ability:** ${code(t.driving)}\n**SPaG Ability:** ${code(t.spag)}\n**Moderation Ability:** ${code(t.moderation)}\n**Total Score:** ${code(`${t.total}/30`)}`),
      quote(`**Training Notes:** ${t.notes}`),
      t.status === 'void' && `Voided by <@${t.voidedBy}>.`,
      ...(withButtons ? ['---', row(
        button(`training:claim:${t.id}`, t.status === 'claimed' ? 'Roles Claimed' : 'Claim Roles', 'green', !open || !passed),
        button(`training:void:${t.id}`, 'Void Result', 'red', !open),
      )] : []),
    ],
  });
}

export const commands = {
  async 'training request'(i) {
    if (!has(i.member, 'modInTraining')) return tell(i, 'Only people with the Mod In Training role can request training.');
    await i.deferReply({ flags: 64 });
    const channel = await getChannel(i.client, CHANNELS.trainingRequests);
    await channel.send(card({
      mentions: { roles: [ROLES.staffInstructor] },
      body: [
        `## Training Request\n${roleTag('staffInstructor')}, <@${i.user.id}> is ready to be trained.`,
        quote(`**Trainee:** <@${i.user.id}>\n**Roblox Username:** ${code(i.options.getString('roblox_username', true))}\n**Age Group:** ${code(i.options.getString('age_group', true))}`),
        quote(`**Notes:** ${i.options.getString('notes', true)}`),
      ],
    }));
    await tell(i, 'Your training request was sent. A staff instructor will reach out to you.');
  },

  async 'training results'(i) {
    if (!has(i.member, 'staffInstructor')) return tell(i, 'Only staff instructors can send training results.');
    const user = i.options.getUser('trainee', true);
    if (user.id === i.user.id) return tell(i, "You can't send results for yourself.");
    await i.deferReply({ flags: 64 });
    const member = await getMember(i.guild, user.id);
    if (!member || !has(member, 'modInTraining')) return tell(i, "That person doesn't have the Mod In Training role.");
    const [driving, spag, moderation] = ['driving', 'spag', 'moderation'].map((k) => i.options.getInteger(k, true));
    const t = {
      id: nextId(), traineeId: user.id, trainerId: i.user.id, driving, spag, moderation,
      total: driving + spag + moderation, notes: i.options.getString('notes', true), status: 'open',
    };
    const channel = await getChannel(i.client, CHANNELS.trainingRequests);
    db.trainings[t.id] = t;
    save();
    const message = await channel.send(resultCard(t));
    const sent = await dm(user, resultCard(t, false));
    await tell(i, `Results posted: ${message.url}${sent ? '' : "\nTheir DMs are closed, so I couldn't send them a copy."}`);
  },
};

async function claim(i, t) {
  if (i.user.id !== t.traineeId) return tell(i, 'Only the trainee can claim these roles.');
  if (t.status !== 'open' || t.total < TRAINING_PASS) return tell(i, "These roles can't be claimed.");
  const member = await getMember(i.guild, i.user.id);
  if (!member || !has(member, 'modInTraining')) return tell(i, "You don't have the Mod In Training role anymore, so there's nothing to claim.");
  await i.deferUpdate();
  await changeRoles(member, {
    remove: [ROLES.modInTraining, ROLES.awaitingTraining],
    add: [ROLES.staffTeam, ROLES.staffDivider, RANKS[0].id, teamRoles(i.guild)[RANKS[0].team]].filter(Boolean),
  }, 'Passed training');
  t.status = 'claimed';
  db.rankedAt[i.user.id] = Date.now();
  save();
  await swap(i, resultCard(t));
  await tell(i, `Welcome to the staff team! You're now a **${RANKS[0].name}**.`);
}

async function voidResult(i, t) {
  if (!has(i.member, 'staffInstructor')) return tell(i, 'Only staff instructors can void results.');
  if (t.status !== 'open') return tell(i, 'This result was already claimed or voided.');
  Object.assign(t, { status: 'void', voidedBy: i.user.id });
  save();
  await swap(i, resultCard(t));
}

export async function onButton(i, [action, id]) {
  return lock(`training:${id}`, () => {
    const t = db.trainings[id];
    if (!t) return tell(i, "I don't have a record of this result.");
    return action === 'claim' ? claim(i, t) : voidResult(i, t);
  });
}
