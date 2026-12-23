import fs from 'node:fs';
import path from 'node:path';

const dir = process.env.SDRP_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(import.meta.dirname, '..', 'data');
const file = path.join(dir, 'bot-data.json');

const defaults = () => ({
  nextId: 1,
  appSessions: {},   // userId -> application in progress
  applications: {},  // id -> finished application
  cooldowns: {},     // "type:userId" -> time they can apply again
  tickets: {},       // channelId -> ticket
  trainings: {},     // id -> training result
  trainingRequests: {}, // id -> training request
  session: { online: false },
  waves: {},         // wave key -> progress
  lastWave: null,
  suspensions: {},   // userId -> { from, until, done }
  infractions: {},   // id -> infraction, including any roles that were taken
  stickyRoles: {},   // userId -> blacklist, terminated or suspended roles to put back if they rejoin
  lastOnline: null,  // so people who joined while the bot was off can be caught up
  rankedAt: {},      // userId -> when they first became staff
  melonlyIds: {},    // Melonly member ID -> Discord ID
});

function load() {
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file)) return defaults();
  try {
    return { ...defaults(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (error) {
    const backup = `${file}.broken-${Date.now()}`;
    fs.renameSync(file, backup);
    console.error(`The data file could not be read, so it was moved to ${backup} and a new one was started.`, error.message);
    return defaults();
  }
}

export const db = load();

// Writes to a temp file first, so a crash mid-write can't destroy the data.
export function save() {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(db, null, 1));
  fs.renameSync(`${file}.tmp`, file);
}

export function nextId() {
  const id = String(db.nextId++);
  save();
  return id;
}
