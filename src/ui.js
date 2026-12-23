import path from 'node:path';
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, SeparatorBuilder, TextDisplayBuilder,
} from 'discord.js';
import { COLOR } from './config.js';

const asset = (file) => path.join(import.meta.dirname, '..', 'assets', file);
const image = (file, description) => new MediaGalleryBuilder().addItems(
  new MediaGalleryItemBuilder().setURL(`attachment://${file}`).setDescription(description));

/**
 * Builds a navy-and-gold card.
 * body: strings (text), '---' (divider line), or button/dropdown rows.
 * mentions: who may actually be pinged. Nobody, unless listed.
 */
export function card({ banner, body, strip = true, mentions = {} }) {
  const box = new ContainerBuilder().setAccentColor(COLOR);
  const files = [];
  const parts = [...body];
  if (banner) {
    box.addMediaGalleryComponents(image(`${banner}.jpg`, `${banner} banner`));
    box.addSeparatorComponents(new SeparatorBuilder());
    files.push(new AttachmentBuilder(asset(`${banner}.jpg`), { name: `${banner}.jpg` }));
  }
  for (const part of parts) {
    if (part === '---') box.addSeparatorComponents(new SeparatorBuilder());
    else if (typeof part === 'string') box.addTextDisplayComponents(new TextDisplayBuilder().setContent(part));
    else if (part) box.addActionRowComponents(part);
  }
  if (strip) {
    box.addSeparatorComponents(new SeparatorBuilder());
    box.addMediaGalleryComponents(image('strip.png', 'San Diego Roleplay'));
    files.push(new AttachmentBuilder(asset('strip.png'), { name: 'strip.png' }));
  }
  return {
    components: [box],
    files,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [], users: mentions.users ?? [], roles: mentions.roles ?? [] },
  };
}

/** Same card, but for editing a message: swaps the old images for fresh ones. */
export const forEdit = (c) => ({ ...c, flags: MessageFlags.IsComponentsV2, attachments: [] });

/** Edits a panel while keeping the images already on it, and re-uploads them only if that fails. */
export async function lightEdit(message, c) {
  try {
    const edited = await message.edit({ components: c.components, flags: MessageFlags.IsComponentsV2, allowedMentions: c.allowedMentions });
    if (!JSON.stringify(edited.components).includes('"url":"attachment://')) return edited;
  } catch (error) {
    if (error.code === 10008 || error.code === 10003) throw error; // message or channel was deleted
  }
  return message.edit(forEdit(c));
}

export const row = (...items) => new ActionRowBuilder().addComponents(...items);

const STYLES = { gray: ButtonStyle.Secondary, green: ButtonStyle.Success, red: ButtonStyle.Danger, blue: ButtonStyle.Primary };
export const button = (id, label, style = 'gray', disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(STYLES[style]).setDisabled(disabled);
export const linkButton = (url, label) => new ButtonBuilder().setURL(url).setLabel(label).setStyle(ButtonStyle.Link);

/** Replaces the message someone clicked on. Answers Discord first, so a slow image upload can't time out. */
export async function swap(i, c) {
  if (!i.deferred && !i.replied) await i.deferUpdate();
  await i.editReply(forEdit(c));
}

/** Replies privately with a card. */
export async function show(i, c) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  await i.editReply({ ...c, flags: MessageFlags.IsComponentsV2 });
}
