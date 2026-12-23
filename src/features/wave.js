import { CHANNELS, DOUBLE_PROMOTION_HOURS, RANKS, ROLES, TIMEZONE } from '../config.js';
import { waveActivity } from '../melonly.js';
import { rankOf, setRank, WAVE_TOP } from '../ranks.js';
import { db, save } from '../store.js';
import { button, card, row } from '../ui.js';
import { changeRoles, code, duration, getChannel, getMember, has, HOUR, lock, paginate, stamp, tell } from '../util.js';

const DAY = 24 * HOUR;

/** Midnight at the start of a calendar day in the server's time zone (handles daylight saving). */
function midnight(y, m, d) {
  const utc = Date.UTC(y, m, d);
  const offsetAt = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
  };
  const guess = utc - offsetAt(utc);
  return utc - offsetAt(guess);
}

/**
 * A wave runs Saturday through Friday. On a Friday this is the current wave, counted up to now.
 * On any other day it's the last wave that finished.
 */
export function waveWindow(now, lastWave) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  const sinceFriday = (weekday + 2) % 7;
  const [y, m, d] = [Number(p.year), Number(p.month) - 1, Number(p.day) - sinceFriday];
  let start = midnight(y, m, d - 6);
  const end = sinceFriday === 0 ? now : midnight(y, m, d + 1);
  // If last week's wave was closed early on its Friday, pick up the shifts from after that moment.
  if (lastWave && lastWave.end < start && lastWave.end > start - DAY) start = lastWave.end;
  return { key: new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10), start, end };
}

/** Decides what happens to one staff member. */
export function judge({ rank, ms, leave, isNew, suspended }) {
  if (suspended) return { kind: 'suspended' };
  const { quota } = RANKS[rank];
  if (ms >= quota * HOUR) {
    if (rank >= WAVE_TOP || quota === 0) return { kind: 'met' };
    const steps = ms >= DOUBLE_PROMOTION_HOURS * HOUR ? 2 : 1;
    const to = Math.min(rank + steps, WAVE_TOP);
    return { kind: 'promote', to, double: steps === 2 };
  }
  if (leave) return { kind: 'leave' };
  if (isNew) return { kind: 'new' };
  return { kind: 'missed' };
}

const wasSuspended = (id, start, end) => {
  const s = db.suspensions[id];
  return !!s && s.until > start && s.from < end;
};

const name = (rank) => RANKS[rank].name;
const tag = (id) => `<@${id}>`;

const noticeFor = (member) => (has(member, 'inactivity2') ? 0 : has(member, 'inactivity1') ? 2 : 1);

function promoteLine(p) {
  return `- ${tag(p.id)}: ${name(p.rank)} → **${name(p.to)}** (${duration(p.ms)}${p.double ? ', double promotion' : ''})`;
}
/** What the promotions channel sees: the new rank only. */
function announceLine(p) {
  return `- ${tag(p.id)}: ${code(name(p.to))} (${duration(p.ms)}${p.double ? ', double promotion' : ''})`;
}
function missedLine(p) {
  const action = p.notice ? `gets Inactivity Notice ${p.notice}` : 'already has Inactivity Notice 2';
  return `- ${tag(p.id)}: ${name(p.rank)}, ${duration(p.ms)} of ${RANKS[p.rank].quota}h (${action})`;
}

const previews = new Map(); // key -> plan waiting for Confirm

async function run(i) {
  if (!has(i.member, 'development')) return tell(i, 'Only the development team can do that.');
  const { key, start, end } = waveWindow(Date.now(), db.lastWave);
  if (db.waves[key]?.finished) return tell(i, `The wave ending ${stamp(end, 'D')} was already run. The next one can be run on Friday.`);
  await i.deferReply({ flags: 64 });

  const { worked, leave, unmatched } = await waveActivity(start, end);
  const members = await i.guild.members.fetch();
  const done = db.waves[key]?.people ?? {};
  const people = [];
  for (const member of members.values()) {
    const rank = rankOf(member);
    if (rank < 0 || done[member.id]) continue;
    const ms = worked.get(member.id) ?? 0;
    const verdict = judge({ rank, ms, leave: leave.has(member.id), isNew: (db.rankedAt[member.id] ?? 0) > start, suspended: wasSuspended(member.id, start, end) });
    people.push({ id: member.id, rank, ms, ...verdict, notice: verdict.kind === 'missed' ? noticeFor(member) : undefined });
  }
  people.sort((a, b) => b.rank - a.rank || b.ms - a.ms);
  const of = (kind) => people.filter((p) => p.kind === kind);
  previews.set(key, { start, end, people });

  const section = (title, lines) => (lines.length ? [`**${title} (${lines.length})**`, ...lines] : []);
  const text = [
    ...section('Promotions', of('promote').map(promoteLine)),
    ...section('Missed quota', of('missed').map(missedLine)),
    ...section('Met quota, promoted by hand only', of('met').filter((p) => RANKS[p.rank].quota).map((p) => `- ${tag(p.id)}: ${name(p.rank)} (${duration(p.ms)})`)),
    ...section('On leave, skipped', of('leave').map((p) => `- ${tag(p.id)}`)),
    ...section('Suspended this wave, skipped', of('suspended').map((p) => `- ${tag(p.id)}`)),
    ...section('Joined staff this wave, no notice', of('new').map((p) => `- ${tag(p.id)}: ${duration(p.ms)}`)),
    ...section("Shifts I couldn't match to a Discord account", unmatched.map((u) => `- Melonly member \`${u.memberId}\`: ${duration(u.ms)}`)),
  ];
  const pages = paginate(text.length ? text : ['Nobody on the staff ladder needs a change.'], 3200, '\n');
  const actions = of('promote').length + of('missed').length;
  for (let n = 0; n < pages.length; n++) {
    const last = n === pages.length - 1;
    const c = card({
      strip: last,
      body: [
        ...(n === 0 ? [`## Wave preview\n${stamp(start)} to ${stamp(end)}\nNothing has changed yet. Check the list, then confirm.`, '---'] : []),
        pages[n],
        ...(last ? ['---', row(button(`wave:confirm:${key}`, `Confirm ${actions} change${actions === 1 ? '' : 's'}`, 'green'), button(`wave:cancel:${key}`, 'Cancel'))] : []),
      ],
    });
    if (n === 0) await i.editReply(c);
    else await i.followUp({ ...c, flags: c.flags | 64 });
  }
}

async function confirm(i, key) {
  const plan = previews.get(key);
  if (!plan) return tell(i, 'This preview has expired. Run `/wave run` again.');
  if (db.waves[key]?.finished) return tell(i, 'This wave was already run.');
  const promotions = await getChannel(i.client, CHANNELS.promotions);
  const infractions = await getChannel(i.client, CHANNELS.infractions);
  previews.delete(key);
  await i.deferUpdate();
  await i.editReply(card({ strip: false, body: ['Working on it. This can take a minute with a big team.'] }));

  // Each person is saved as soon as they're done, so a crash halfway can't promote anyone twice.
  const wave = db.waves[key] ??= { finished: false, people: {} };
  const failed = [];
  for (const p of plan.people) {
    if (p.kind !== 'promote' && p.kind !== 'missed') continue;
    if (wave.people[p.id]) continue;
    try {
      await lock(`rank:${p.id}`, async () => {
        const member = await getMember(i.guild, p.id);
        if (!member) throw new Error('left the server');
        if (rankOf(member) !== p.rank) throw new Error('their rank changed since the preview');
        if (p.kind === 'promote') await setRank(member, p.to, `Wave ending ${key}`);
        else {
          p.notice = noticeFor(member);
          if (p.notice) {
            await changeRoles(member, { remove: [ROLES.inactivity1], add: [ROLES[`inactivity${p.notice}`]] }, `Missed quota, wave ending ${key}`);
          }
        }
      });
      wave.people[p.id] = { ...p };
      save();
    } catch (error) {
      failed.push(`- ${tag(p.id)}: ${error.message}`);
    }
  }

  const everyone = Object.values(wave.people);
  const post = async (channel, title, intro, lines) => {
    for (const [n, page] of paginate(lines, 3200, '\n').entries()) {
      await channel.send(card({
        mentions: { users: [...page.matchAll(/<@(\d+)>/g)].map((m) => m[1]) },
        body: [...(n === 0 ? [`## ${title}\n${intro}`, '---'] : []), page],
      }));
    }
  };
  const dates = `${stamp(plan.start, 'D')} to ${stamp(plan.end, 'D')}`;
  const problems = [];
  const promoted = everyone.filter((p) => p.kind === 'promote');
  const missed = everyone.filter((p) => p.kind === 'missed');
  await post(promotions, 'Wave Promotions', `${dates}\nCongratulations to everyone who was promoted this wave!`, promoted.map(announceLine))
    .catch((e) => problems.push(`I couldn't post in the promotions channel (${e.message})`));
  await post(infractions, 'Missed Quota', `${dates}\nThese staff members didn't reach their shift quota this wave.`, missed.map(missedLine))
    .catch((e) => problems.push(`I couldn't post in the infractions channel (${e.message})`));

  wave.finished = true;
  db.lastWave = { key, end: plan.end };
  save();
  await i.editReply(card({
    body: [
      `## Wave finished\n**Promoted:** ${promoted.length}\n**Missed quota:** ${missed.length}`,
      ...paginate(failed.length ? ["**Couldn't change these people, so do them by hand:**", ...failed] : [], 2500, '\n').slice(0, 1),
      ...(problems.length ? [problems.join('\n')] : []),
    ],
  }));
}

export const commands = { 'wave run': (i) => lock('wave', () => run(i)) };

export async function onButton(i, [action, key]) {
  if (!has(i.member, 'development')) return tell(i, 'Only the development team can do that.');
  if (action === 'confirm') return lock('wave', () => confirm(i, key));
  previews.delete(key);
  await i.deferUpdate();
  await i.editReply(card({ strip: false, body: ['Cancelled. Nothing was changed.'] }));
}
