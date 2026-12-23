import { CHANNELS, HIGH_RANK_PROMOTE_CAP, RANKS } from '../config.js';
import { DEV_FROM, HR_CAP, rankOf, setRank } from '../ranks.js';
import { db, save } from '../store.js';
import { card } from '../ui.js';
import { box, code, getChannel, getMember, has, lock, tell } from '../util.js';

/** Returns why this promotion isn't allowed, or null if it's fine. Ranks are ladder positions. */
export function whyNot({ self, isHigh, isSenior, isDev, isOwner, promoter, current, target, isStaffTeam, isBlacklisted }) {
  if (!isHigh && !isSenior && !isDev) return 'Only the High Rank team and above can promote people.';
  if (self) return "You can't promote yourself.";
  if (!isDev) { // the development team can promote anyone to any rank
    // Management ranks come with Senior High Rank.
    if (target >= DEV_FROM) return 'Only the development team can promote someone to a Management rank.';
    const mine = isOwner ? Infinity : promoter;
    if (mine < 0) return "You don't have a rank on the staff ladder, so I can't tell who is below you.";
    if (current >= mine) return 'You can only promote people ranked below you.';
    if (target >= mine) return 'You can only promote someone to a rank below your own.';
    if (!isSenior && target > HR_CAP) return `High Rank can only promote up to ${HIGH_RANK_PROMOTE_CAP}. Ask someone with Senior High Rank.`;
  }
  if (current < 0 && !isStaffTeam) {
    if (!isSenior && !isDev) return "That person isn't on the staff team. Only Senior High Rank or the development team can bring someone in without training.";
    if (isBlacklisted) return "That person is staff blacklisted. Take the blacklist role off them first if you're sure.";
  }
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
      const role = i.options.getRole('rank', true);
      const target = RANKS.findIndex((r) => r.id === role.id);
      if (target < 0) return tell(i, `${code(role.name)} isn't a staff rank. Pick one like ${code('Moderator')} or ${code('Trial Supervisor')}.`);
      const reason = i.options.getString('reason');
      const problem = whyNot({
        self: user.id === i.user.id, isHigh: has(i.member, 'highRank'), isSenior: has(i.member, 'seniorHighRank'),
        isDev: has(i.member, 'development'),
        isOwner: i.guild.ownerId === i.user.id, promoter: rankOf(i.member), current, target, isStaffTeam: has(member, 'staffTeam'), isBlacklisted: has(member, 'staffBlacklist'),
      });
      if (problem) return tell(i, problem);

      const channel = await getChannel(i.client, CHANNELS.promotions);
      const hire = current < 0 && !has(member, 'staffTeam');
      await setRank(member, target, `Promoted by ${i.user.username}`, { hire });
      if (hire) { // so they don't get an inactivity notice for a wave they joined halfway through
        db.rankedAt[user.id] = Date.now();
        save();
      }
      const posted = await channel.send(card({
        mentions: { users: [user.id] },
        body: [
          '## Staff Promotion',
          `Congratulations, <@${user.id}>! You've been promoted to ${code(RANKS[target].name)}.`,
          [`**Promoted By:** <@${i.user.id}>`, reason && `**Reason:** ${box(reason)}`].filter(Boolean).join('\n'),
        ],
      })).catch((e) => { console.error('Could not post a promotion:', e.message); });
      await tell(i, `<@${user.id}> is now **${RANKS[target].name}**.${posted ? '' : " I couldn't post it in the promotions channel though, so check my access there."}`);
    });
  },
};
