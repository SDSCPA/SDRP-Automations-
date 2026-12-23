import fs from 'node:fs';
import path from 'node:path';

// On Railway the keys come from the Variables tab. On your own computer they come from settings.env.
const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_PROJECT_ID);
const settings = path.join(import.meta.dirname, '..', 'settings.env');
if (!onRailway) {
  if (!fs.existsSync(settings)) fs.copyFileSync(path.join(import.meta.dirname, '..', 'settings.template.env'), settings);
  process.loadEnvFile(settings);
}

const token = process.env.BOT_TOKEN?.trim();
if (!token) {
  console.error(onRailway
    ? 'No bot token yet. In Railway, open this service, go to Variables, and add BOT_TOKEN.'
    : 'No bot token yet. Open settings.env, paste your token after BOT_TOKEN=, save, and start again.');
  process.exit(1);
}

const { createBot } = await import('./bot.js');
process.on('unhandledRejection', (error) => console.error('Unexpected problem:', error));

try {
  const client = createBot();
  await client.login(token);
  // Railway sends this before each redeploy. Leaving cleanly stops the old copy answering alongside the new one.
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, async () => {
      client.stopTimers();
      await client.destroy();
      process.exit(0);
    });
  }
} catch (error) {
  if (/disallowed intents/i.test(error.message)) {
    console.error('Turn on "Server Members Intent" and "Message Content Intent" in the Developer Portal (your app > Bot), then start again.');
  } else if (error.code === 'TokenInvalid' || error.status === 401) {
    console.error('Discord did not accept the bot token. Reset it in the Developer Portal and update BOT_TOKEN with the new one.');
  } else {
    console.error('Could not log in:', error.message);
  }
  process.exit(1);
}
