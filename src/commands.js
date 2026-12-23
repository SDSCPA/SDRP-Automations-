import { SlashCommandBuilder } from 'discord.js';
import { INFRACTION_TYPES } from './content.js';
import * as applications from './features/applications.js';
import * as infractions from './features/infractions.js';
import * as promotions from './features/promotions.js';
import * as regulations from './features/regulations.js';
import * as sessions from './features/sessions.js';
import * as tickets from './features/tickets.js';
import * as training from './features/training.js';
import * as wave from './features/wave.js';
import { has, tell } from './util.js';

const choices = (list) => list.map((x) => ({ name: x, value: x }));
const make = (name, description) => new SlashCommandBuilder().setName(name).setDescription(description).setContexts(0);
const user = (name, description) => (o) => o.setName(name).setDescription(description).setRequired(true);
const score = (name, label) => (o) => o.setName(name).setDescription(`${label} score, 0 to 10`).setMinValue(0).setMaxValue(10).setRequired(true);

export const definitions = [
  make('applications', 'Post the applications panel (development team)'),

  make('ticket', 'Ticket commands')
    .addSubcommand((s) => s.setName('menu').setDescription('Post the ticket panel (development team)'))
    .addSubcommand((s) => s.setName('close').setDescription('Close this ticket now (whoever claimed it, Senior High Rank, development team)'))
    .addSubcommand((s) => s.setName('close-request').setDescription('Ask the person who opened this ticket if it can be closed'))
    .addSubcommand((s) => s.setName('rename').setDescription('Rename this ticket')
      .addStringOption((o) => o.setName('name').setDescription('The new name').setMaxLength(90).setRequired(true)))
    .addSubcommand((s) => s.setName('add').setDescription('Add someone to this ticket')
      .addUserOption(user('user', 'Who to add'))),

  make('regulation', 'Regulation commands')
    .addSubcommand((s) => s.setName('menu').setDescription('Post the regulations panel (development team)')),

  make('session', 'Session commands')
    .addSubcommand((s) => s.setName('panel').setDescription('Post the live session panel (development team)'))
    .addSubcommand((s) => s.setName('start').setDescription('Start a session and ping the notification role (session managers)'))
    .addSubcommand((s) => s.setName('end').setDescription('End the session (session managers)')),

  make('infract', 'Give a staff member an infraction (support team and above)')
    .addUserOption(user('user', 'Who is being infracted'))
    .addStringOption((o) => o.setName('type').setDescription('The kind of infraction').setRequired(true).addChoices(choices(Object.keys(INFRACTION_TYPES))))
    .addStringOption((o) => o.setName('reason').setDescription('Why they are being infracted').setMaxLength(1500).setRequired(true))
    .addStringOption((o) => o.setName('appealable').setDescription('Can they appeal it?').setRequired(true)
      .addChoices({ name: 'Yes', value: 'yes' }, { name: 'No', value: 'no' })),

  make('promote', 'Promote a staff member (High Rank and above)')
    .addUserOption(user('user', 'Who to promote'))
    .addRoleOption((o) => o.setName('rank').setDescription('Their new rank').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Shown in the promotions channel').setMaxLength(1000)),

  make('training', 'Training commands')
    .addSubcommand((s) => s.setName('request').setDescription('Ask to be trained (Mod In Training)')
      .addStringOption((o) => o.setName('roblox_username').setDescription('Your Roblox username').setMaxLength(40).setRequired(true))
      .addStringOption((o) => o.setName('age_group').setDescription('Your age group').setRequired(true).addChoices(choices(['13-15', '16-17', '18-20', '21+'])))
      .addStringOption((o) => o.setName('notes').setDescription('Your availability and anything we should know').setMaxLength(1000).setRequired(true)))
    .addSubcommand((s) => s.setName('results').setDescription('Send training results (staff instructors)')
      .addUserOption(user('trainee', 'Who you trained'))
      .addIntegerOption(score('driving', 'Driving'))
      .addIntegerOption(score('spag', 'Spelling, punctuation and grammar'))
      .addIntegerOption(score('moderation', 'Moderation'))
      .addStringOption((o) => o.setName('notes').setDescription('How the training went').setMaxLength(1500).setRequired(true))),

  make('wave', 'Wave commands')
    .addSubcommand((s) => s.setName('run').setDescription('Preview and run the weekly promotions (development team)')),

  make('role-ids', 'List every role and its ID (development team)'),
];

/** Only the development team may run this. */
const devOnly = (fn) => async (i) => (has(i.member, 'development') ? fn(i) : tell(i, 'Only the development team can do that.'));

const postPanel = (send) => devOnly(async (i) => {
  await i.deferReply({ flags: 64 });
  await send(i.channel);
  await tell(i, 'Posted.');
});

export const handlers = {
  ...tickets.commands, ...infractions.commands, ...sessions.commands,
  ...promotions.commands, ...training.commands, ...wave.commands,
  applications: postPanel((c) => c.send(applications.panel())),
  'ticket menu': postPanel((c) => c.send(tickets.panel())),
  'regulation menu': postPanel((c) => c.send(regulations.panel())),
  'session panel': postPanel((c) => sessions.postPanel(c)),
  'role-ids': devOnly(async (i) => {
    const lines = [...i.guild.roles.cache.values()].sort((a, b) => b.position - a.position).map((r) => `${r.id}  ${r.name}`);
    await i.reply({ content: 'Every role, highest first:', files: [{ attachment: Buffer.from(lines.join('\n')), name: 'role-ids.txt' }], flags: 64 });
  }),
};

export const features = { app: applications, ticket: tickets, reg: regulations, infract: infractions, session: sessions, training, wave };
