import { Client, Events, GatewayIntentBits as Intent, Partials } from 'discord.js';
import { logCommand } from './commandlog.js';
import { definitions, features, handlers } from './commands.js';
import { GUILD_ID } from './config.js';
import { expireSessions, onDirectMessage } from './features/applications.js';
import { endSuspensions } from './features/infractions.js';
import { catchUp, onJoin, onMemberUpdate, stillOnline } from './features/joinroles.js';
import { startLoop } from './features/sessions.js';
import { ensureAllStaffRoles, ensureStaffRoles } from './features/staffdivider.js';
import { onChannelDelete } from './features/tickets.js';
import { selfCheck } from './selfcheck.js';
import { tell, UserError } from './util.js';

async function route(i) {
  if (i.guildId && i.guildId !== GUILD_ID) return;
  if (i.isChatInputCommand()) {
    const name = [i.commandName, i.options.getSubcommand(false)].filter(Boolean).join(' ');
    // Runs alongside the command, so a logging problem can't slow it down or stop it.
    logCommand(i, name).catch((error) => console.error('Could not log a command:', error.message));
    return handlers[name]?.(i);
  }
  if (!i.customId) return;
  const [feature, ...args] = i.customId.split(':');
  const f = features[feature];
  if (i.isButton()) return f?.onButton?.(i, args);
  if (i.isStringSelectMenu()) return f?.onSelect?.(i, args);
  if (i.isModalSubmit()) return f?.onModal?.(i, args);
}

export function createBot(options = {}) {
  const client = new Client({
    intents: [Intent.Guilds, Intent.GuildMembers, Intent.GuildMessages, Intent.MessageContent, Intent.DirectMessages],
    partials: [Partials.Channel, Partials.Message],
    allowedMentions: { parse: [] },
    ...options,
  });
  const timers = [];

  client.once(Events.ClientReady, async () => {
    try {
      const guild = await client.guilds.fetch(GUILD_ID).catch(() => null);
      if (!guild) {
        console.error('The bot is not in your server yet. Invite it, then restart.');
        return;
      }
      await guild.commands.set(definitions.map((d) => d.toJSON()));
      console.log(`Online as ${client.user.username}. ${definitions.length} commands registered.`);
      const problems = await selfCheck(guild);
      if (problems.length) console.log(`\nThings to fix:\n${problems.map((p) => `  - ${p}`).join('\n')}\n`);
      else console.log('Setup check passed. Every channel and role was found.');
      timers.push(startLoop(client), setInterval(() => expireSessions(client).catch(console.error), 15_000),
        setInterval(() => endSuspensions(guild).catch(console.error), 60_000));
      await endSuspensions(guild); // any that ran out while the bot was off
      await catchUp(guild);
      timers.push(setInterval(stillOnline, 60_000));
      await ensureAllStaffRoles(guild);
      client.emit('botReady', problems);
    } catch (error) {
      console.error('Startup problem:', error);
    }
  });

  client.on(Events.InteractionCreate, async (i) => {
    try {
      await route(i);
    } catch (error) {
      if (!(error instanceof UserError)) console.error(`Problem with ${i.commandName ?? i.customId}:`, error);
      await tell(i, error instanceof UserError ? error.message : `Something went wrong: ${String(error.message).slice(0, 300)}\nThe full details are in the bot's logs.`).catch(() => {});
    }
  });

  client.on(Events.MessageCreate, (message) => {
    if (message.author.bot || message.guildId) return;
    onDirectMessage(message).catch((error) => console.error('Problem with a DM:', error));
  });

  client.on(Events.ChannelDelete, onChannelDelete);
  client.on(Events.GuildMemberAdd, (member) => {
    if (member.guild.id === GUILD_ID) onJoin(member)?.catch((error) => console.error('Problem with a new member:', error.message));
  });
  client.on(Events.GuildMemberUpdate, (_, member) => {
    if (member.guild.id !== GUILD_ID) return;
    onMemberUpdate(member);
    ensureStaffRoles(member).catch((error) => console.error('Problem updating staff roles:', error.message));
  });
  client.on(Events.Error, (error) => console.error('Connection problem:', error.message));
  client.stopTimers = () => timers.forEach(clearInterval);
  return client;
}
