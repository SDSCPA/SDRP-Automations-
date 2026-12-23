import { CHANNELS, RANKS, ROLES, TRAINING_PASS } from '../config.js';
import { teamRoles } from '../ranks.js';
import { db, nextId, save } from '../store.js';
import { button, card, row, swap } from '../ui.js';
import { box, can, changeRoles, code, dm, getChannel, getMember, has, lock, quote, roleTag, tell } from '../util.js';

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
      quote(`**Training Notes:** ${box(t.notes)}`),
      t.status === 'void' && `Voided by <@${t.voidedBy}>.`,
      ...(withButtons ? ['---', row(
        button(`training:claim:${t.id}`, t.status === 'claimed' ? 'Roles Claimed' : 'Claim Roles', 'green', !open || !passed),
        button(`training:void:${t.id}`, 'Void Result', 'red', !open),
      )] : []),
    ],
  });
}

function requestCard(r) {
  return card({
    mentions: { roles: [ROLES.staffInstructor] },
    body: [
      `## Training Request\n${roleTag('staffInstructor')}, <@${r.userId}> is ready to be trained.`,
      quote(`**Trainee:** <@${r.userId}>\n**Roblox Username:** ${code(r.roblox)}\n**Age Group:** ${code(r.ageGroup)}`),
      quote(`**Notes:** ${box(r.notes)}`),
      r.claimedBy && `**Claimed by:** <@${r.claimedBy}>`,
      '---',
      row(button(`training:accept:${r.id}`, r.claimedBy ? 'Claimed' : 'Claim Training', 'green', Boolean(r.claimedBy))),
    ],
  });
}

export const commands = {
  async 'training request'(i) {
    if (!can(i.member, 'modInTraining')) return tell(i, 'Only people with the Mod In Training role can request training.');
    await i.deferReply({ flags: 64 });
    const channel = await getChannel(i.client, CHANNELS.trainingRequests);
    const r = {
      id: nextId(), userId: i.user.id, roblox: i.options.getString('roblox_username', true),
      ageGroup: i.options.getString('age_group', true), notes: i.options.getString('notes', true), claimedBy: null,
    };
    db.trainingRequests[r.id] = r;
    save();
    await channel.send(requestCard(r));
    await tell(i, 'Your training request was sent. You\'ll get a DM when a staff instructor accepts it.');
  },

  async 'training results'(i) {
    if (!can(i.member, 'staffInstructor')) return tell(i, 'Only staff instructors can send training results.');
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
    const channel = await getChannel(i.client, CHANNELS.trainingResults);
    db.trainings[t.id] = t;
    save();
    const message = await channel.send(resultCard(t));
    const sent = await dm(user, resultCard(t, false));
    await tell(i, `Results posted: ${message.url}${sent ? '' : "\nTheir DMs are closed, so I couldn't send them a copy."}`);
  },
};

async function acceptRequest(i, r) {
  if (!can(i.member, 'staffInstructor')) return tell(i, 'Only staff instructors can claim training requests.');
  if (r.userId === i.user.id) return tell(i, "You can't claim your own training request.");
  if (r.claimedBy) return tell(i, `<@${r.claimedBy}> already claimed this one.`);
  r.claimedBy = i.user.id;
  save();
  await swap(i, requestCard(r));
  const user = await i.client.users.fetch(r.userId).catch(() => null);
  const sent = user && await dm(user, card({
    body: [`## Your training was accepted\n<@${i.user.id}> (${code(i.user.username)}) will be training you for San Diego Roleplay. They'll reach out to set up a time.`],
  }));
  await tell(i, sent ? `Claimed. I've told <@${r.userId}> that you're training them.` : `Claimed, but <@${r.userId}>'s DMs are closed, so message them in the server.`);
}

async function claim(i, t) {
  if (i.user.id !== t.traineeId) return tell(i, 'Only the trainee can claim these roles.');
  if (t.status !== 'open' || t.total < TRAINING_PASS) return tell(i, "These roles can't be claimed.");
  const member = await getMember(i.guild, i.user.id);
  if (!member || !has(member, 'modInTraining')) return tell(i, "You don't have the Mod In Training role anymore, so there's nothing to claim.");
  await i.deferUpdate();
  await changeRoles(member, {
    remove: [ROLES.modInTraining, ROLES.awaitingTraining],
    add: [ROLES.staffTeam, ROLES.staffDivider, ROLES.staffDividerTop, RANKS[0].id, teamRoles(i.guild)[RANKS[0].team]].filter(Boolean),
  }, 'Passed training');
  t.status = 'claimed';
  db.rankedAt[i.user.id] = Date.now();
  save();
  await swap(i, resultCard(t));
  await tell(i, `Welcome to the staff team! You're now a **${RANKS[0].name}**.`);
}

async function voidResult(i, t) {
  if (!can(i.member, 'staffInstructor')) return tell(i, 'Only staff instructors can void results.');
  if (t.status !== 'open') return tell(i, 'This result was already claimed or voided.');
  Object.assign(t, { status: 'void', voidedBy: i.user.id });
  save();
  await swap(i, resultCard(t));
}

export async function onButton(i, [action, id]) {
  return lock(`training:${id}`, () => {
    if (action === 'accept') {
      const r = db.trainingRequests[id];
      return r ? acceptRequest(i, r) : tell(i, "I don't have a record of this request.");
    }
    const t = db.trainings[id];
    if (!t) return tell(i, "I don't have a record of this result.");
    return action === 'claim' ? claim(i, t) : voidResult(i, t);
  });
}
