import {
  LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { APPLICATION_COOLDOWN_MIN, APPLICATION_TIMEOUT_MIN, CHANNELS, ROLES } from '../config.js';
import { APPLICATIONS } from '../content.js';
import { db, nextId, save } from '../store.js';
import { button, card, forEdit, linkButton, row, swap } from '../ui.js';
import { box, can, changeRoles, countSentences, dm, getChannel, getMember, has, lock, MINUTE, paginate, quote, roleTag, stamp, tell } from '../util.js';
import { askReason } from './tickets.js';

const OUTCOMES = {
  accept: { label: 'Accept', word: 'Accepted', style: 'green' },
  deny: { label: 'Deny', word: 'Denied', style: 'red' },
  blacklist: { label: 'Staff Blacklist', word: 'Staff Blacklist', style: 'gray' },
};
const outcomesFor = (type) => (type === 'staff' ? ['accept', 'deny', 'blacklist'] : ['accept', 'deny']);
const cooldownKey = (type, userId) => `${type}:${userId}`;
const setCooldown = (type, userId) => { db.cooldowns[cooldownKey(type, userId)] = Date.now() + APPLICATION_COOLDOWN_MIN * MINUTE; };

export const panel = () => card({
  banner: 'applications',
  body: [
    quote('Want to be part of the team? **Staff Applications** and **Media Applications** are open to our members, and you can appeal an in-game ban here too.'),
    '---',
    row(
      button('app:start:staff', 'Staff Application'),
      button('app:media', 'Media Application'),
      button('app:start:appeal', 'Ban Appeal'),
    ),
  ],
});

// ---------- The DM conversation ----------

const cancelRow = () => row(button('app:cancel', 'Cancel', 'red'));

function rulesCard(type) {
  const a = APPLICATIONS[type];
  return card({
    banner: 'regulations',
    body: [
      `## ${a.name}\n${a.rulesTitle}, read these rules:`,
      a.rules.map((r) => `- ${r}`).join('\n'),
      '---',
      `I'll ask you ${a.questions.length} questions, one at a time. Type each answer here as a normal message. If you go ${APPLICATION_TIMEOUT_MIN} minutes without answering, the application ends.`,
      row(button('app:agree', 'I Agree', 'green'), button('app:cancel', 'Cancel', 'red')),
    ],
  });
}

const notice = (title, text) => card({ body: [`### ${title}\n${text}`], strip: false });

async function start(i, type) {
  const a = APPLICATIONS[type];
  const userId = i.user.id;
  if (type === 'staff' && has(i.member, 'staffBlacklist')) return tell(i, "You're blacklisted from the staff team, so you can't apply.");
  if (db.appSessions[userId]) return tell(i, 'You already have an application open. Check your DMs with me to finish or cancel it.');
  if (Object.values(db.applications).some((x) => x.userId === userId && x.type === type && x.status === 'pending')) {
    return tell(i, `Your ${a.name.toLowerCase()} is still waiting for a decision.`);
  }
  const until = db.cooldowns[cooldownKey(type, userId)] ?? 0;
  if (until > Date.now()) return tell(i, `You can start a new ${a.name.toLowerCase()} ${stamp(until, 'R')}.`);

  await i.deferReply({ flags: 64 });
  const message = await dm(i.user, rulesCard(type));
  if (!message) {
    return tell(i, "I couldn't DM you. Open your DMs for this server (server name > Privacy Settings > Direct Messages), then click the button again.");
  }
  db.appSessions[userId] = { type, step: -1, answers: [], lastAt: Date.now(), promptId: message.id };
  save();
  await i.editReply({
    content: "Check your DMs. I've sent you the rules to get started.",
    components: [row(linkButton(message.url, 'Open DMs'))],
  });
}

/** Takes the buttons off the last question so old ones can't be clicked. */
async function clearPrompt(user, session) {
  const channel = await user.createDM().catch(() => null);
  const message = await channel?.messages.fetch(session.promptId).catch(() => null);
  if (!message) return;
  const done = session.step < 0
    ? notice(APPLICATIONS[session.type].name, 'You agreed to the rules.')
    : questionCard(session, false);
  await message.edit(forEdit(done)).catch(() => {});
}

function questionCard(session, withCancel = true) {
  const { questions, name } = APPLICATIONS[session.type];
  const { q, min } = questions[session.step];
  return card({
    strip: false,
    body: [
      `-# ${name} · Question ${session.step + 1} of ${questions.length}`,
      `### ${q}${min ? `\n-# At least ${min} sentences.` : ''}`,
      withCancel && cancelRow(),
    ],
  });
}

async function ask(user, session) {
  const message = await user.send(questionCard(session));
  session.promptId = message.id;
  session.lastAt = Date.now();
  save();
}

async function agree(i) {
  const session = db.appSessions[i.user.id];
  if (!session || session.step !== -1) return tell(i, 'This application is no longer open.');
  await swap(i, notice(APPLICATIONS[session.type].name, 'You agreed to the rules. Good luck!'));
  session.step = 0;
  await ask(i.user, session);
}

async function cancel(i) {
  const session = db.appSessions[i.user.id];
  if (!session) return tell(i, 'This application is no longer open.');
  delete db.appSessions[i.user.id];
  setCooldown(session.type, i.user.id);
  save();
  await swap(i, notice('Application cancelled', `Nothing was sent. You can start again ${stamp(db.cooldowns[cooldownKey(session.type, i.user.id)], 'R')}.`));
}

/** Every DM someone sends the bot comes here. */
export function onDirectMessage(message) {
  return lock(`app:${message.author.id}`, async () => {
    const user = message.author;
    const session = db.appSessions[user.id];
    if (!session) return;
    if (session.step < 0) {
      await user.send('Click **I Agree** on the rules first, then I\'ll ask the first question.');
      return;
    }
    const { questions } = APPLICATIONS[session.type];
    if (session.step < questions.length) {
      const { min } = questions[session.step];
      const files = [...message.attachments.values()].map((f) => f.url);
      const answer = [message.content.trim(), ...files].filter(Boolean).join('\n');
      if (!answer) return void await user.send('I can only read text, so please type your answer.');
      session.lastAt = Date.now();
      if (min && countSentences(message.content) < min) {
        save();
        await user.send(`That answer is too short. This question needs at least **${min} sentences**, each ending with a period. Send the whole answer again in one message.`);
        return;
      }
      session.answers.push(answer);
      await clearPrompt(user, session);
      session.step++;
      save();
      if (session.step < questions.length) return void await ask(user, session);
    }
    await submit(message.client, user, session);
  });
}

/** Ends applications that have been quiet too long. Runs on a timer. */
export async function expireSessions(client, now = Date.now()) {
  for (const userId of Object.keys(db.appSessions)) {
    await lock(`app:${userId}`, async () => {
      const session = db.appSessions[userId];
      if (!session || now - session.lastAt < APPLICATION_TIMEOUT_MIN * MINUTE) return;
      delete db.appSessions[userId];
      setCooldown(session.type, userId);
      save();
      const user = await client.users.fetch(userId).catch(() => null);
      if (!user) return;
      if (session.step < APPLICATIONS[session.type].questions.length) await clearPrompt(user, session);
      await dm(user, notice('Application timed out', `You went ${APPLICATION_TIMEOUT_MIN} minutes without answering, so nothing was sent. You can start again ${stamp(db.cooldowns[cooldownKey(session.type, userId)], 'R')}.`));
    });
  }
}

// ---------- The finished application ----------

function applicationPages(app) {
  const { questions } = APPLICATIONS[app.type];
  return paginate(questions.map(({ q }, n) => `**${n + 1}. ${q}**\n${quote(app.answers[n])}`), 3200);
}

function applicationCard(app, pages, n, footer) {
  const a = APPLICATIONS[app.type];
  const first = n === 0;
  const last = n === pages.length - 1;
  return card({
    banner: first ? 'applications' : undefined,
    strip: last,
    mentions: first ? { roles: [ROLES.applicationReader] } : {},
    body: [
      first && `## New ${a.name}\n**Applicant:** <@${app.userId}> (\`${app.userId}\`)\n**Submitted:** ${stamp(app.submittedAt)}\n${roleTag('applicationReader')}`,
      first && '---',
      pages[n],
      last && '---',
      ...(last ? [footer] : []),
    ].filter(Boolean),
  });
}

const reviewButtons = (app) => row(...outcomesFor(app.type).map((o) => button(`app:review:${o}:${app.id}`, OUTCOMES[o].label, OUTCOMES[o].style)));

async function submit(client, user, session) {
  const app = { id: nextId(), type: session.type, userId: user.id, answers: session.answers, submittedAt: Date.now(), status: 'pending' };
  const pages = applicationPages(app);
  try {
    const channel = await getChannel(client, app.type === 'appeal' ? CHANNELS.banAppeals : CHANNELS.applications);
    for (let n = 0; n < pages.length; n++) await channel.send(applicationCard(app, pages, n, reviewButtons(app)));
  } catch (error) {
    console.error('Could not post an application:', error.message);
    await dm(user, "Your answers are saved, but I couldn't send them to the staff team. Tell a staff member, then send me any message to try again.");
    return;
  }
  db.applications[app.id] = app;
  delete db.appSessions[user.id];
  save();
  await dm(user, card({ body: [`## ${APPLICATIONS[app.type].name} sent\nThanks for applying to San Diego Roleplay. Our team will review your answers, and I'll DM you the result.`] }));
}

// ---------- Accept, deny, blacklist ----------

async function openReview(i, outcome, id) {
  if (!can(i.member, 'applicationReader')) return tell(i, 'Only application readers can do that.');
  if (db.applications[id]?.status !== 'pending') return tell(i, 'This application has already been decided.');
  await i.showModal(new ModalBuilder()
    .setCustomId(`app:decide:${outcome}:${id}`)
    .setTitle(OUTCOMES[outcome].word)
    .addLabelComponents(new LabelBuilder()
      .setLabel('Notes for the applicant')
      .setDescription('They will see this in their DM and in the results channel.')
      .setTextInputComponent(new TextInputBuilder().setCustomId('notes').setStyle(TextInputStyle.Paragraph).setMaxLength(1500).setRequired(true))));
}

async function decide(i, outcome, id) {
  if (!can(i.member, 'applicationReader')) return tell(i, 'Only application readers can do that.');
  const app = db.applications[id];
  if (app?.status !== 'pending') return tell(i, 'Someone else already decided this application.');
  const notes = i.fields.getTextInputValue('notes').trim();
  const { word } = OUTCOMES[outcome];
  const { name } = APPLICATIONS[app.type];
  const results = await getChannel(i.client, CHANNELS.results);

  Object.assign(app, { status: outcome, reviewerId: i.user.id, notes, decidedAt: Date.now() });
  if (outcome === 'deny') setCooldown(app.type, app.userId);
  save();

  const pages = applicationPages(app);
  await swap(i, applicationCard(app, pages, pages.length - 1,
    `**${word}** by <@${i.user.id}> ${stamp(app.decidedAt, 'R')}\n${quote(box(notes))}`));

  const problems = [];
  const member = await getMember(i.guild, app.userId);
  const give = { accept: ['awaitingTraining', 'modInTraining', 'staffDividerTop'], blacklist: ['staffBlacklist'] }[outcome];
  if (app.type === 'staff' && give) {
    if (!member) problems.push("they left the server, so I couldn't give them any roles");
    else await changeRoles(member, { add: give.map((k) => ROLES[k]) }, `${name}: ${word}`).catch((e) => problems.push(`I couldn't give them their roles (${e.message})`));
  }

  await results.send(card({
    mentions: { users: [app.userId] },
    body: [
      `## ${name} Results — ${word}`,
      `**Applicant:** <@${app.userId}>\n**Reviewed By:** <@${i.user.id}>\n**Reason:** ${box(notes)}`,
    ],
  })).catch((e) => problems.push(`I couldn't post in the results channel (${e.message})`));

  const next = {
    'staff:accept': `You've been given the training roles. Use \`/training request\` in the server to book your training.`,
    'appeal:accept': 'A staff member will lift your ban.',
    'staff:deny': `You can apply again ${stamp(Date.now() + APPLICATION_COOLDOWN_MIN * MINUTE, 'R')}.`,
    'appeal:deny': `You can appeal again ${stamp(Date.now() + APPLICATION_COOLDOWN_MIN * MINUTE, 'R')}.`,
    'staff:blacklist': "You can't apply for the staff team again.",
  }[`${app.type}:${outcome}`];
  const user = await i.client.users.fetch(app.userId).catch(() => null);
  const sent = user && await dm(user, card({ body: [`## ${name} — ${word}`, `**Notes from the reviewer:**\n${quote(box(notes))}`, next] }));
  if (!sent) problems.push('their DMs are closed, so they only have the results channel');
  await tell(i, problems.length ? `Saved as **${word}**, but ${problems.join('; ')}.` : `Saved as **${word}**. The applicant has been told.`);
}

export async function onButton(i, [action, a, b]) {
  if (action === 'media') return askReason(i, 'media');
  if (action === 'review') return openReview(i, a, b);
  return lock(`app:${i.user.id}`, () => {
    if (action === 'start') return start(i, a);
    if (action === 'agree') return agree(i);
    if (action === 'cancel') return cancel(i);
  });
}

export async function onModal(i, [action, outcome, id]) {
  if (action === 'decide') return lock(`review:${id}`, () => decide(i, outcome, id));
}
