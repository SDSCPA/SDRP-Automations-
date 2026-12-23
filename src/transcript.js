import { TIMEZONE } from './config.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const time = new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, dateStyle: 'medium', timeStyle: 'short' });

/** Pulls the text out of the bot's own cards. */
function cardText(components) {
  return components.flatMap((c) => {
    const j = c.toJSON ? c.toJSON() : c;
    return [...(typeof j.content === 'string' ? [j.content] : []), ...cardText(j.components ?? [])];
  });
}

/** Turns <@id> style mentions into names. */
function readable(text, guild) {
  return text
    .replace(/<@!?(\d+)>/g, (_, id) => `@${guild.members.cache.get(id)?.displayName ?? guild.client.users.cache.get(id)?.username ?? id}`)
    .replace(/<@&(\d+)>/g, (_, id) => `@${guild.roles.cache.get(id)?.name ?? id}`)
    .replace(/<#(\d+)>/g, (_, id) => `#${guild.channels.cache.get(id)?.name ?? id}`)
    .replace(/<t:(\d+)(?::\w)?>/g, (_, s) => time.format(Number(s) * 1000));
}

export async function buildTranscript(channel, ticket, typeName) {
  const messages = [];
  let before;
  for (;;) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    messages.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last().id;
  }
  messages.reverse();

  const rows = messages.map((m) => {
    const card = cardText(m.components).join('\n').replace(/^(?:#{1,3}|-#|>) /gm, '').replaceAll('**', '');
    const text = readable([m.content, card].filter(Boolean).join('\n'), channel.guild);
    const files = [...m.attachments.values()].filter((a) => a.name !== 'strip.png').map((a) => `<a href="${esc(a.url)}">${esc(a.name)}</a>`).join('<br>');
    return `<article${m.author.bot ? ' class="bot"' : ''}><header><b>${esc(m.member?.displayName ?? m.author.username)}</b> <span>${esc(m.author.username)} · ${time.format(m.createdTimestamp)}</span></header><p>${esc(text)}</p>${files}</article>`;
  });

  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(channel.name)}</title>
<style>body{margin:0;background:#070d1c;color:#dfe5f2;font:16px/1.5 system-ui,sans-serif}main{max-width:760px;margin:auto;padding:32px 20px}
h1{color:#f2b233;font-size:24px;margin:0}main>p{color:#93a0bd;margin:4px 0 24px}article{padding:12px 0;border-top:1px solid #1b2745}
header span{color:#93a0bd;font-size:13px}article p{margin:4px 0;white-space:pre-wrap;overflow-wrap:anywhere}.bot b{color:#f2b233}a{color:#7fb0ff}</style>
<main><h1>${esc(channel.name)}</h1><p>${esc(typeName)} · San Diego Roleplay · opened ${time.format(ticket.openedAt)} · ${messages.length} messages</p>
${rows.join('\n')}</main></html>`;
  return { data: Buffer.from(html), name: `transcript-${channel.id}.html`, count: messages.length };
}
