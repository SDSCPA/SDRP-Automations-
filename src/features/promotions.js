import { CHANNELS, HIGH_RANK_PROMOTE_CAP, RANKS } from '../config.js';
import { DEV_FROM, HR_CAP, rankIndex, rankOf, setRank } from '../ranks.js';
import { card } from '../ui.js';
import { getChannel, getMember, has, lock, tell } from '../util.js';

/** Returns why this promotion isn't allowed, or null if it's fine. Ranks are ladder positions. */
export function whyNot({ self, isHigh, isSenior, isDev, isOwner, promoter, current, target, isStaffTeam }) {
  if (!isHigh && !isSenior && !isDev) return 'Only the High Rank team and above can promote people.';
  if (self) return "You can't promote yourself.";
  if (target >= DEV_FROM) {
    // Management ranks come with Senior High Rank, so only the development team hands them out.
    if (!isDev) return 'Only the development team can promote someone to a Management rank.';
  } else {
    if (!isHigh && !isSenior) return 'Only the High Rank team and above can promote to that rank.';
    const mine = isOwner ? Infinity : promoter;
    if (mine < 0) return "You don't have a rank on the staff ladder, so I can't tell who is below you.";
    if (current >= mine) return 'You can only promote people ranked below you.';
    if (target >= mine) return 'You can only promote someone to a rank below your own.';
    if (!isSenior && target > HR_CAP) return `High Rank can only promote up to ${HIGH_RANK_PROMOTE_CAP}. Ask someone with Senior High Rank.`;
  }
  if (current < 0 && !isStaffTeam) return "That person isn't on the staff team. They need to pass training first.";
  if (target === current) return 'They already have that rank.';
  if (target < current) return 'That rank is lower than the one they have now.';
  return null;
}

export const commands = {
  async promote(i) {
    const user = i.options.getUser('user', true);
    await lock(`rank:${user.id}`, async () => {
      await i.deferReply({ flags: 64 });
      const member = await getMember(i.guild, user.id);
      if (!member) return tell(i, "That person isn't in the server.");
      const current = rankOf(member);
      const target = rankIndex(i.options.getString('rank', true));
      const reason = i.options.getString('reason');
      const problem = whyNot({
        self: user.id === i.user.id, isHigh: has(i.member, 'highRank'), isSenior: has(i.member, 'seniorHighRank'),
        isDev: has(i.member, 'development'),
        isOwner: i.guild.ownerId === i.user.id, promoter: rankOf(i.member), current, target, isStaffTeam: has(member, 'staffTeam'),
      });
      if (problem) return tell(i, problem);

      const channel = await getChannel(i.client, CHANNELS.promotions);
      await setRank(member, target, `Promoted by ${i.user.username}`);
      await channel.send(card({
        mentions: { users: [user.id] },
        body: [
          '## Staff Promotion',
          `Congratulations, <@${user.id}>! You've been promoted to **${RANKS[target].name}**.`,
          [
            `**Previous Rank:** ${RANKS[current]?.name ?? 'None'}`,
            `**New Rank:** <@&${RANKS[target].id}>`,
            `**Promoted By:** <@${i.user.id}>`,
            reason && `**Reason:** ${reason}`,
          ].filter(Boolean).join('\n'),
        ],
      }));
      await tell(i, `<@${user.id}> is now **${RANKS[target].name}**.`);
    });
  },
};
