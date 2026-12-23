// All the wording people see in applications and regulations.

const STAFF_RULES = [
  'You must be 13 or older to apply.',
  'No AI. Every answer must be your own words.',
  'No alt accounts. One application per person.',
  'No racism, hate speech, or discrimination of any kind.',
  'Be honest. False or copied answers will get you denied.',
  "Don't spam or harass the staff team about your application.",
  'Our decision is final, and denied applicants can reapply after the cooldown.',
];

const APPEAL_RULES = [
  'No AI. Every answer must be your own words.',
  'Be honest. False or copied answers will get your appeal denied.',
  "Don't spam or harass the staff team about your appeal.",
  'Our decision is final, and denied appeals can be sent again after the cooldown.',
];

export const APPLICATIONS = {
  staff: {
    name: 'Staff Application',
    rules: STAFF_RULES,
    rulesTitle: 'Before you apply',
    questions: [
      { q: 'What is your Roblox username?' },
      { q: 'What is your Discord username?' },
      { q: 'What is your Discord ID?' },
      { q: 'How long have you been in our server?' },
      { q: 'Why do you want to join the staff team?', min: 3 },
      { q: 'What is FRP and how would you handle it?', min: 2 },
      { q: 'What is VDM and how would you handle it?', min: 2 },
      { q: 'What is RDM and how would you handle it?', min: 2 },
      { q: 'What is safe zone violation and how would you handle it?', min: 2 },
      { q: 'What is NSFW roleplay and how would you handle it?', min: 2 },
      { q: 'What is NITRP and how would you handle it?', min: 2 },
      { q: 'What is LTAP and how would you handle it?', min: 2 },
      { q: 'Do you have any questions?' },
    ],
  },
  appeal: {
    name: 'Ban Appeal',
    rules: APPEAL_RULES,
    rulesTitle: 'Before you appeal',
    questions: [
      { q: 'What is your Roblox username?' },
      { q: 'What is your Discord username?' },
      { q: 'What is your Discord ID?' },
      { q: 'What were you banned for?', min: 2 },
      { q: 'Who banned you, if you know?' },
      { q: 'When were you banned?' },
      { q: 'Why do you believe you should be unbanned?', min: 2 },
      { q: 'Do you accept responsibility for what you did?', min: 2 },
      { q: 'What will you do differently if you are unbanned?', min: 2 },
      { q: 'Do you have any proof or anything else to add?' },
    ],
  },
};

export const MAX_MODERATION_POINTS = 60;

// Each inner list is one page.
export const REGULATIONS = {
  ingame: {
    name: 'In-game Regulations',
    pages: [
      [
        ['Meta-Gaming', 'Using outside information to benefit yourself in roleplay.'],
        ['Voice Chat and Radio Abuse', 'No spamming, screaming, or misusing voice chat or the radio.'],
        ['RTO Abuse', "Don't be unprofessional on the in-game RTO."],
        ['Tool Abuse', "Don't misuse in-game tools or items in ways they weren't made for."],
        ['Crash Roleplay', 'You must roleplay after a crash, with realistic reactions and injuries.'],
      ],
      [
        ['In-Game Livery', 'You must use in-game livery and accessories provided by the server.'],
        ['Unrealistic Avatar', 'No pitch white, pitch black, yellow, or blue skin tones. Use a realistic skin shade.'],
        ['Fear Roleplay', 'You must show realistic fear when your life is in danger.'],
        ['Cuff Motion and Cuff Rushing', "Don't move while being cuffed, and don't rush an officer who's cuffing someone."],
      ],
      [
        ['FRP', "Failing to stay in roleplay by doing something that can't happen in real life or is unrealistic to day-to-day life."],
        ['NLR', "After you die, you forget what led up to it and can't return to that scene or seek revenge."],
        ['Safe Zone Violation', "You can't roleplay inside safe zones, which are the spawns."],
        ['RDM', 'Randomly killing a player without roleplay intent behind it.'],
        ['VDM', "Using your vehicle as a weapon, or damaging another player's vehicle, without a real reason."],
      ],
      [
        ['LTAP', 'Leaving the in-game server to avoid a moderation punishment.'],
        ['LTAA', 'Leaving the server to avoid being arrested.'],
        ['NITRP', 'No intent to roleplay. That covers refusing to roleplay, showing no effort to take part, and trolling.'],
        ['NSFW Roleplay', 'No sexual or inappropriate roleplay of any kind.'],
        ['TOS', "Follow Roblox's terms of service."],
      ],
    ],
  },
  discord: {
    name: 'Discord Regulations',
    pages: [
      [
        ['Respect Others', 'Treat every member with respect and keep conversations civil.'],
        ['Causing Drama', "Don't start, stir up, or carry on arguments or drama."],
        ['Voice Chat Abuse', "Don't abuse soundboards, voice calls, or voice filters in our calls."],
        ['Self Promotion', 'No advertising yourself, your server, or your content without permission.'],
        ['NSFW Content', 'No NSFW or inappropriate content of any kind.'],
      ],
      [
        ['Alt Accounts', "Alternate accounts aren't allowed."],
        ['Hate Speech', 'No racism, discrimination, or hate speech.'],
        ['TOS', "Follow Discord's terms of service."],
      ],
    ],
  },
};

export const BANNED_ROLEPLAYS = [
  'DUI Roleplay', 'Animal Roleplay', 'Torture Roleplay', 'ICE Roleplay', 'Suicide Roleplay',
  'Bomb Roleplay', 'Drug Roleplay', 'Furry Roleplay', 'Terrorism Roleplay', 'NSFW Roleplay',
];

export const TICKET_TYPES = {
  general: {
    name: 'General Support', prefix: 'general', category: 'general', emoji: '💬',
    description: 'Questions, inquiries, and anything else you need help with.',
    staff: ['support', 'highRank', 'seniorHighRank', 'development'], ping: ['support'],
  },
  internal: {
    name: 'Internal Affairs', prefix: 'ia', category: 'internal', emoji: '🛡️',
    description: 'Report a staff member.',
    staff: ['support', 'highRank', 'seniorHighRank', 'development'], ping: ['support'],
  },
  highrank: {
    name: 'High Rank Support', prefix: 'highrank', category: 'highrank', emoji: '⭐',
    description: 'Anything that needs management, command, or ownership.',
    staff: ['highRank', 'seniorHighRank', 'development'], ping: ['highRank', 'seniorHighRank'],
  },
  // Opened from the applications panel, not the ticket menu.
  media: {
    name: 'Media Application', prefix: 'media', category: 'highrank', emoji: '🎬', hidden: true,
    description: 'Apply for the media team.',
    staff: ['highRank', 'seniorHighRank', 'development'], ping: ['highRank', 'seniorHighRank'],
  },
};

// gives: roles handed out automatically. Warnings and strikes are given by hand.
export const INFRACTION_TYPES = {
  Notice: {},
  Warn: {},
  Strike: {},
  Suspend: { gives: ['suspended'] },
  Terminate: { gives: ['terminated'], stripsStaff: true },
  'Terminate & Blacklist': { gives: ['terminated', 'staffBlacklist'], stripsStaff: true },
};
