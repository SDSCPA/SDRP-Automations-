// Every ID and number the bot uses lives here. Change them here and restart.

export const GUILD_ID = '1582573501724754062';
export const TIMEZONE = 'America/Los_Angeles'; // decides when "Friday" ends for waves
export const COLOR = 0xf2b233; // gold

export const CHANNELS = {
  applications: '1585036997343453214',
  banAppeals: '1585036997343453214', // same as applications; put a different ID here to split them
  results: '1582579553023426642',
  infractions: '1585039168529113108',
  ticketLogs: '1585039274078900457',
  assistance: '1582577586998087780',
  promotions: '1585042661449146498',
  trainingRequests: '1582583060958941225',
  trainingResults: '1582587871142088794',
  commandLogs: '1585223599965339708',
};

export const TICKET_CATEGORIES = {
  general: '1585041114178650112',
  internal: '1585041153475092480',
  highrank: '1585041222056157357',
};

export const ROLES = {
  development: '1584355214541070519',
  support: '1584726369148076164',
  highRank: '1585036245141037247',
  seniorHighRank: '1585041357716594728',
  applicationReader: '1585037768768233472',
  sessionManager: '1584725666379595787',
  sessionPing: '1584726057485869056',
  staffInstructor: '1584457611028336731',
  staffTeam: '1584450487066042442',
  staffDivider: '1584506493816930395',
  staffDividerTop: '1584506734448345125',
  staffBlacklist: '1584740026674315384',
  terminated: '1584740224179896561',
  suspended: '1584739886827700284',
  awaitingTraining: '1585047261384016062',
  modInTraining: '1585047368561074186',
  inactivity1: '1585043390196744242',
  inactivity2: '1585043471289417900',
};

// Everyone gets these when they join the server.
export const JOIN_ROLES = ['1585253967162507367', '1585255434045096058'];

// Lowest to highest. quota = shift hours needed per wave.
// team = the team role that goes with the rank, found by its name in Discord.
export const RANKS = [
  { name: 'Trial Moderator', id: '1582583897726787715', team: 'Moderation Team', quota: 4 },
  { name: 'Junior Moderator', id: '1585058374326681640', team: 'Moderation Team', quota: 4 },
  { name: 'Moderator', id: '1584442250144915527', team: 'Moderation Team', quota: 4 },
  { name: 'Senior Moderator', id: '1584442299750949025', team: 'Moderation Team', quota: 4 },
  { name: 'Trial Administrator', id: '1584449364561109002', team: 'Administrator Team', quota: 3, add: ['staffInstructor'] },
  { name: 'Junior Administrator', id: '1585056837881831487', team: 'Administrator Team', quota: 3 },
  { name: 'Administrator', id: '1584449395158556752', team: 'Administrator Team', quota: 3 },
  { name: 'Senior Administrator', id: '1584449439966175292', team: 'Administrator Team', quota: 3 },
  { name: 'Trial Internal Affairs', id: '1584448366367080489', team: 'Internal Affairs Team', quota: 2, add: ['support'] },
  { name: 'Junior Internal Affairs', id: '1585056913635151953', team: 'Internal Affairs Team', quota: 2 },
  { name: 'Internal Affairs', id: '1584448809533186139', team: 'Internal Affairs Team', quota: 2 },
  { name: 'Senior Internal Affairs', id: '1584448888276914217', team: 'Internal Affairs Team', quota: 2 },
  { name: 'Trial Supervisor', id: '1584448970124558567', team: 'Supervisor Team', quota: 1, add: ['highRank'] },
  { name: 'Supervisor', id: '1584449013602717836', team: 'Supervisor Team', quota: 1 },
  { name: 'Senior Supervisor', id: '1584449149158424586', team: 'Supervisor Team', quota: 1 },
  { name: 'Junior Management', id: '1584451185287495811', team: 'Management Team', quota: 0, add: ['seniorHighRank', 'applicationReader'], remove: ['support', 'highRank'] },
  { name: 'Management', id: '1584451247350620221', team: 'Management Team', quota: 0 },
  { name: 'Senior Management', id: '1584451288911839333', team: 'Management Team', quota: 0 },
  { name: 'Management Supervisor', id: '1585057312253419540', team: 'Management Team', quota: 0 },
];

export const WAVE_TOP_RANK = 'Senior Administrator'; // waves never promote past this
export const HIGH_RANK_PROMOTE_CAP = 'Senior Administrator'; // above this, /promote needs Senior High Rank
export const DEVELOPMENT_ONLY_FROM = 'Junior Management'; // from here up, /promote needs the development team
export const DOUBLE_PROMOTION_HOURS = 14;

export const SUSPENSION_DAYS = 7;

// Everything a termination takes away, on top of every rank.
export const STAFF_ROLES = [
  'staffTeam', 'support', 'highRank', 'seniorHighRank', 'applicationReader', 'sessionManager', 'staffInstructor',
  'development', 'staffDivider', 'staffDividerTop', 'awaitingTraining', 'modInTraining', 'inactivity1', 'inactivity2', 'suspended',
];
export const TEAM_NAMES = [...new Set(RANKS.map((r) => r.team))];

export const TRAINING_PASS = 20; // out of 30

export const APPLICATION_TIMEOUT_MIN = 15;
export const APPLICATION_COOLDOWN_MIN = 30;

export const SESSION_REFRESH_SECONDS = 60;
