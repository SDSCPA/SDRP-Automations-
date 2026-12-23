import { CHANNELS } from './config.js';
import { card } from './ui.js';
import { code, getChannel, stamp } from './util.js';

const shorten = (text) => (text.length > 500 ? `${text.slice(0, 500)}...` : text);

/** Posts who ran which command, where, and with what. Never pings anyone. */
export async function logCommand(i, name) {
  const options = i.options.data.flatMap((o) => o.options ?? (o.type === 1 ? [] : [o]));
  const lines = options.map((o) => `- **${o.name}:** ${o.user ? `<@${o.user.id}>` : o.role ? code(o.role.name) : shorten(String(o.value))}`);
  const channel = await getChannel(i.client, CHANNELS.commandLogs);
  await channel.send(card({
    strip: false,
    body: [
      `### Command used: /${name}\n**User:** <@${i.user.id}> (\`${i.user.id}\`)\n**Channel:** <#${i.channelId}>\n**Time:** ${stamp(i.createdTimestamp)}`,
      ...(lines.length ? [lines.join('\n')] : []),
    ],
  }));
}
