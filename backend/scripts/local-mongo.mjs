import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const backendRoot = resolve(scriptDir, '..');
const dbPath = resolve(backendRoot, '.data', 'mongo');
const port = Number(process.env.LOCAL_MONGO_PORT ?? 27017);
const verifyOnly = process.argv.includes('--verify');

mkdirSync(dbPath, { recursive: true });

const mongod = await MongoMemoryServer.create({
  instance: {
    ip: '127.0.0.1,::1',
    port,
    portGeneration: false,
    dbName: 'smart_attendance_dev',
    dbPath,
    storageEngine: 'wiredTiger',
    args: ['--ipv6'],
  },
});

const uri = `mongodb://127.0.0.1:${port}/smart_attendance_dev`;

if (verifyOnly) {
  await mongoose.connect(`mongodb://localhost:${port}/smart_attendance_dev`);
  const ping = await mongoose.connection.db?.admin().ping();
  console.log(`Verified Local MongoDB (localhost:${port}):`, JSON.stringify(ping));
  await mongoose.disconnect();
  await mongod.stop();
  process.exit(0);
}

console.log(`Local MongoDB ready at ${uri}`);
console.log(`Persistent data directory: ${dbPath}`);
console.log('Keep this terminal open while running:');
console.log('  npm run db:migrate');
console.log('  npm run db:seed');
console.log('  npm run dev');
console.log('Press Ctrl+C to stop.');

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nStopping local MongoDB (${signal})...`);
  await mongod.stop();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
