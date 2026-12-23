import { StringSelectMenuBuilder } from 'discord.js';
import { BANNED_ROLEPLAYS, MAX_MODERATION_POINTS, REGULATIONS } from '../content.js';
import { button, card, lightEdit, row, show, swap } from '../ui.js';
import { quote } from '../util.js';

export const panel = () => card({
  banner: 'regulations',
  body: [
    quote("While you're in our Discord or playing on our in-game server, you must follow our strictly moderated regulations. They **must not be broken**."),
    quote(`The most moderation points you can receive is \`${MAX_MODERATION_POINTS}\`. Reach it and you'll be banned from our community.`),
    '---',
    row(new StringSelectMenuBuilder().setCustomId('reg:rules').setPlaceholder('Choose your regulations').addOptions(
      { value: 'ingame', label: 'In-game Regulations', description: 'Rules for our in-game server' },
      { value: 'discord', label: 'Discord Regulations', description: 'Rules for our Discord server' })),
    '---',
    row(new StringSelectMenuBuilder().setCustomId('reg:more').setPlaceholder('Choose a category').addOptions(
      { value: 'banned', label: 'Banned Roleplays', description: 'Roleplays that will get you banned' })),
  ],
});

export function rulesPage(set, n) {
  const { name, pages } = REGULATIONS[set];
  const rules = pages[n].map(([title, text]) => `### ${title}\n${quote(text)}`);
  return card({
    banner: 'regulations',
    body: [
      `-# ${name}`,
      ...rules,
      '---',
      row(
        button(`reg:page:${set}:${n - 1}`, '<', 'gray', n === 0),
        button('reg:here', `Page ${n + 1} of ${pages.length}`, 'gray', true),
        button(`reg:page:${set}:${n + 1}`, '>', 'gray', n === pages.length - 1),
      ),
    ],
  });
}

export const bannedPage = () => card({
  body: [
    `## Banned Roleplays\n${quote("Taking part in any of these roleplays will get you banned from San Diego Roleplay. They aren't tolerated under any circumstances. These bans can be appealed.")}`,
    '---',
    BANNED_ROLEPLAYS.map((r) => `- ${r}`).join('\n'),
  ],
});

export async function onSelect(i) {
  await show(i, i.values[0] === 'banned' ? bannedPage() : rulesPage(i.values[0], 0));
  await lightEdit(i.message, panel()).catch(() => {}); // clears the dropdown for next time
}

export async function onButton(i, [action, set, n]) {
  if (action === 'page') await swap(i, rulesPage(set, Number(n)));
}
