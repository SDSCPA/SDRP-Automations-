import { ChannelType, PermissionFlagsBits as P, StringSelectMenuBuilder } from 'discord.js';
import { CHANNELS, ROLES, TICKET_CATEGORIES } from '../config.js';
import { TICKET_TYPES } from '../content.js';
import { db, save } from '../store.js';
import { button, card, lightEdit, row, swap } from '../ui.js';
import { dm, getChannel, getMember, has, lock, quote, roleTag, stamp, tell, UserError } from '../util.js';
import { buildTranscript } from '../transcript.js';

const SEE = [P.ViewChannel, P.ReadMessageHistory];
const TALK = [P.SendMessages, P.AttachFiles, P.EmbedLinks];
const canAlwaysTalk = ['highRank', 'seniorHighRank'];

const isStaff = (member, ticket) => has(member, ...TICKET_TYPES[ticket.type].staff);

export const panel = () => card({
  banner: 'assistance',
  body: [
    quote('Need a hand? Pick the option that fits below and a private ticket will open with our team.'),
    quote('Please open one ticket at a time, and explain everything in your first message so we can help faster.'),
    '---',
    row(new StringSelectMenuBuilder().setCustomId('ticket:open').setPlaceholder('Choose a ticket type').addOptions(
      Object.entries(TICKET_TYPES).filter(([, t]) => !t.hidden).map(([value, t]) => ({ value, label: t.name, description: t.description, emoji: t.emoji })))),
  ],
});

const channelName = (prefix, username) => `${prefix}-${username}`.toLowerCase().replace(/\s+/g, '-').slice(0, 95);

function ticketCard(ticket) {
  const t = TICKET_TYPES[ticket.type];
  return card({
    mentions: { users: [ticket.openerId], roles: [ROLES[t.ping]] },
    body: [
      `## ${t.name}`,
      `Welcome, <@${ticket.openerId}>. ${roleTag(t.ping)} will be with you soon.`,
      quote(ticket.type === 'media'
        ? "Tell us about your content and link your channels. The team will ask you the rest of their questions here."
        : 'While you wait, tell us what you need and add any screenshots or clips.'),
      '---',
      ticket.claimerId ? `**Claimed by:** <@${ticket.claimerId}>` : null,
      row(button('ticket:claim', ticket.claimerId ? 'Claimed' : 'Claim', 'green', !!ticket.claimerId)),
    ],
  });
}

export function openTicket(i, type) {
  return lock(`open-ticket:${i.user.id}`, async () => {
    await i.deferReply({ flags: 64 });
    const t = TICKET_TYPES[type];
    const existing = Object.entries(db.tickets).find(([, x]) => x.openerId === i.user.id && x.type === type);
    if (existing) return tell(i, `You already have a ${t.name.toLowerCase()} ticket open: <#${existing[0]}>`);

    const me = i.client.user.id;
    let channel;
    try {
      channel = await i.guild.channels.create({
        name: channelName(t.prefix, i.user.username),
        type: ChannelType.GuildText,
        parent: TICKET_CATEGORIES[t.category],
        topic: `${t.name} ticket opened by ${i.user.username}`,
        permissionOverwrites: [
          { id: i.guild.id, deny: [P.ViewChannel] },
          { id: me, allow: [...SEE, ...TALK, P.ManageChannels] },
          { id: i.user.id, allow: [...SEE, ...TALK] },
          ...t.staff.map((key) => ({ id: ROLES[key], allow: [...SEE, ...TALK] })),
        ],
      });
    } catch (error) {
      console.error('Could not open a ticket:', error.message);
      throw new UserError("I couldn't open the ticket channel. Staff: check that the ticket category still exists, isn't full (50 channels), and that I have the Administrator permission.");
    }
    const ticket = { type, openerId: i.user.id, claimerId: null, openedAt: Date.now() };
    db.tickets[channel.id] = ticket;
    save();
    await channel.send(ticketCard(ticket));
    await tell(i, `Your ticket is open: <#${channel.id}>`);
  });
}

/** Discord allows 2 renames per channel every 10 minutes. Extra ones wait their turn, so never hold up a reply for them. */
async function rename(channel, name) {
  const work = channel.setName(name).then(() => 'done', (e) => { console.error('Rename failed:', e.message); return 'failed'; });
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, 5000, 'queued'); });
  const result = await Promise.race([work, slow]);
  clearTimeout(timer);
  return result;
}

const log = async (client, payload) => (await getChannel(client, CHANNELS.ticketLogs)).send(payload);

async function claim(i) {
  const ticket = db.tickets[i.channelId];
  if (!ticket) return tell(i, "I don't have a record of this ticket.");
  if (!isStaff(i.member, ticket)) return tell(i, 'Only staff can claim tickets.');
  if (ticket.openerId === i.user.id) return tell(i, "You can't claim your own ticket.");
  if (ticket.claimerId) return tell(i, `<@${ticket.claimerId}> already claimed this ticket.`);

  ticket.claimerId = i.user.id;
  ticket.claimedAt = Date.now();
  save();
  await swap(i, ticketCard(ticket));

  // Give the claimer their own permission first, then mute the rest of the team.
  const overwrites = i.channel.permissionOverwrites;
  const talk = { ViewChannel: true, ReadMessageHistory: true, SendMessages: true, AttachFiles: true, EmbedLinks: true };
  await overwrites.edit(i.user.id, talk);
  for (const key of TICKET_TYPES[ticket.type].staff) {
    if (!canAlwaysTalk.includes(key)) await overwrites.edit(ROLES[key], { SendMessages: false });
  }
  await i.channel.send(card({ strip: false, body: [`<@${i.user.id}> has claimed this ticket and will be helping you.`] }));
  await log(i.client, card({
    body: [`### Ticket claimed\n**Ticket:** <#${i.channelId}> (${TICKET_TYPES[ticket.type].name})\n**Claimed by:** <@${i.user.id}>\n**Opened by:** <@${ticket.openerId}>`],
  })).catch((e) => console.error('Could not log a claim:', e.message));
  await rename(i.channel, `🟢-${i.user.username}`);
}

function ticketFor(i) {
  const ticket = db.tickets[i.channelId];
  if (!ticket) throw new UserError('Use this inside a ticket channel.');
  return ticket;
}

async function closeRequest(i) {
  const ticket = ticketFor(i);
  if (!isStaff(i.member, ticket)) return tell(i, 'Only the staff member who claimed this ticket can do that.');
  if (!ticket.claimerId) return tell(i, 'Claim the ticket first.');
  if (ticket.claimerId !== i.user.id) {
    // If the claimer is gone, a high rank can step in so the ticket isn't stuck open.
    const claimer = await getMember(i.guild, ticket.claimerId);
    const abandoned = !claimer || !isStaff(claimer, ticket);
    if (!abandoned || !has(i.member, ...canAlwaysTalk)) return tell(i, `Only <@${ticket.claimerId}>, who claimed this ticket, can do that.`);
  }
  if (!await getMember(i.guild, ticket.openerId)) {
    await i.reply({ content: 'The person who opened this ticket has left the server, so I\'m closing it now.' });
    return close(i.channel, ticket, i.user.id);
  }
  await i.reply(card({
    strip: false,
    mentions: { users: [ticket.openerId] },
    body: [
      `### Close this ticket?\n<@${ticket.openerId}>, <@${i.user.id}> thinks this is sorted. Close it if you're done, or continue if you still need help.`,
      row(button('ticket:close', 'Close', 'red'), button('ticket:continue', 'Continue')),
    ],
  }));
}

async function answerClose(i, action) {
  const ticket = db.tickets[i.channelId];
  if (!ticket) return tell(i, 'This ticket is already closed.');
  if (i.user.id !== ticket.openerId) return tell(i, 'Only the person who opened this ticket can choose.');
  if (action === 'continue') {
    return swap(i, card({
      strip: false, mentions: { users: [ticket.claimerId] },
      body: [`<@${ticket.openerId}> still needs help, so this ticket stays open.`],
    }));
  }
  await swap(i, card({ strip: false, body: ['Closing this ticket and saving the transcript.'] }));
  await close(i.channel, ticket, i.user.id);
}

const closing = new Set();

async function close(channel, ticket, closedBy) {
  if (closing.has(channel.id)) return;
  closing.add(channel.id);
  try {
    const t = TICKET_TYPES[ticket.type];
    const transcript = await buildTranscript(channel, ticket, t.name);
    const attach = () => ({ attachment: transcript.data, name: transcript.name });
    const details = `**Type:** ${t.name}\n**Opened by:** <@${ticket.openerId}> ${stamp(ticket.openedAt)}\n**Claimed by:** ${ticket.claimerId ? `<@${ticket.claimerId}>` : 'Nobody'}\n**Closed by:** <@${closedBy}>`;

    // The log copy is saved first. If that fails the channel is kept, so nothing is lost.
    await log(channel.client, {
      content: `### Ticket closed: ${channel.name}\n${details}\n**Messages:** ${transcript.count}`,
      files: [attach()], allowedMentions: { parse: [] },
    });
    const opener = await channel.client.users.fetch(ticket.openerId).catch(() => null);
    if (opener) await dm(opener, { content: `### Your ${t.name} ticket was closed\n${details}\nHere's your transcript. Download it and open it in a browser.`, files: [attach()] });
    await channel.delete('Ticket closed');
    delete db.tickets[channel.id];
    save();
  } catch (error) {
    console.error('Could not close a ticket:', error);
    await channel.send("I couldn't close this ticket. I need access to the ticket logs channel and permission to delete this one.").catch(() => {});
  } finally {
    closing.delete(channel.id);
  }
}

export const commands = {
  'ticket close-request': closeRequest,

  async 'ticket rename'(i) {
    const ticket = ticketFor(i);
    if (!isStaff(i.member, ticket)) return tell(i, 'Only staff on this ticket can rename it.');
    await i.deferReply({ flags: 64 });
    const result = await rename(i.channel, i.options.getString('name', true));
    await tell(i, {
      done: 'Renamed.',
      queued: 'Discord only allows two renames every 10 minutes, so this one will go through when that clears.',
      failed: "Discord didn't accept that name. Try a different one.",
    }[result]);
  },

  async 'ticket add'(i) {
    const ticket = ticketFor(i);
    if (!isStaff(i.member, ticket)) return tell(i, 'Only staff on this ticket can add people.');
    const user = i.options.getUser('user', true);
    if (!await getMember(i.guild, user.id)) return tell(i, "That person isn't in the server.");
    await i.channel.permissionOverwrites.edit(user.id, { ViewChannel: true, ReadMessageHistory: true, SendMessages: true, AttachFiles: true, EmbedLinks: true });
    await i.reply(card({ strip: false, mentions: { users: [user.id] }, body: [`<@${user.id}> was added to this ticket by <@${i.user.id}>.`] }));
  },
};

export async function onButton(i, [action]) {
  return lock(`ticket:${i.channelId}`, () => (action === 'claim' ? claim(i) : answerClose(i, action)));
}

export async function onSelect(i) {
  await openTicket(i, i.values[0]);
  await lightEdit(i.message, panel()).catch(() => {}); // clears the dropdown for next time
}

export function onChannelDelete(channel) {
  if (!db.tickets[channel.id]) return;
  delete db.tickets[channel.id];
  save();
}
