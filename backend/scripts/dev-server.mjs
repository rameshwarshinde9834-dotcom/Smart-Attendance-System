import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const backendRoot = resolve(scriptDir, '..');
const tsxCli = resolve(backendRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const smokeTest = process.argv.includes('--smoke-test');

dotenv.config({ path: resolve(backendRoot, '.env') });

const mongodbUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smart_attendance_dev';
const port = Number(process.env.PORT || 4000);

function parseLocalMongoTarget(uri) {
  if (!uri.startsWith('mongodb://')) {
    return null;
  }
  try {
    const parsed = new URL(uri);
    const host = parsed.hostname;
    if (host !== '127.0.0.1' && host !== 'localhost') {
      return null;
    }
    const mongoPort = parsed.port ? Number(parsed.port) : 27017;
    const dbName = parsed.pathname.replace(/^\//, '') || 'smart_attendance_dev';
    return { host, port: mongoPort, dbName };
  } catch {
    return null;
  }
}

function isTcpPortReachable(host, targetPort) {
  return new Promise((resolvePromise) => {
    const socket = net.createConnection({ host, port: targetPort });
    let settled = false;
    const finish = (reachable) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolvePromise(reachable);
    };
    socket.setTimeout(600);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function runNodeScript(args) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, {
      cwd: backendRoot,
      env: process.env,
      stdio: 'inherit',
    });
    child.once('error', rejectPromise);
    child.once('exit', (code) => {
      resolvePromise(code ?? 1);
    });
  });
}

let mongod = null;
const localTarget = parseLocalMongoTarget(mongodbUri);

if (localTarget) {
  const alreadyRunning = await isTcpPortReachable(localTarget.host, localTarget.port);
  if (!alreadyRunning) {
    const dbPath = resolve(backendRoot, '.data', 'mongo');
    mkdirSync(dbPath, { recursive: true });
    console.log(
      `No MongoDB detected at ${localTarget.host}:${localTarget.port}. Starting local persistent MongoDB in ${dbPath}...`,
    );
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mongod = await MongoMemoryServer.create({
      instance: {
        ip: '127.0.0.1,::1',
        port: localTarget.port,
        portGeneration: false,
        dbName: localTarget.dbName,
        dbPath,
        storageEngine: 'wiredTiger',
        args: ['--ipv6'],
      },
    });
    console.log(`Local MongoDB ready at ${mongodbUri}`);

    const migrateCode = await runNodeScript([tsxCli, 'src/database/migrate.ts', 'up']);
    if (migrateCode !== 0) {
      await mongod.stop();
      process.exit(migrateCode);
    }

    await mongoose.connect(mongodbUri);
    const tenantCount = await mongoose.connection.db
      ?.collection('tenants')
      .countDocuments({}, { limit: 1 });
    await mongoose.disconnect();

    if (!tenantCount) {
      console.log('Database has no tenant data yet. Running baseline seed (db:seed)...');
      const seedCode = await runNodeScript([tsxCli, 'src/database/seed.ts']);
      if (seedCode !== 0) {
        await mongod.stop();
        process.exit(seedCode);
      }
    }
  }
}

const serverArgs = smokeTest ? [tsxCli, 'src/server.ts'] : [tsxCli, 'watch', 'src/server.ts'];
const serverChild = spawn(process.execPath, serverArgs, {
  cwd: backendRoot,
  env: process.env,
  stdio: smokeTest ? ['ignore', 'pipe', 'pipe'] : 'inherit',
});

let cleaningUp = false;
async function cleanup(exitCode) {
  if (cleaningUp) return;
  cleaningUp = true;
  if (serverChild.exitCode === null && !serverChild.killed) {
    serverChild.kill('SIGTERM');
    await new Promise((resolvePromise) => {
      const timer = setTimeout(resolvePromise, 3000);
      serverChild.once('exit', () => {
        clearTimeout(timer);
        resolvePromise();
      });
    });
  }
  if (mongod) {
    await mongod.stop();
  }
  process.exit(exitCode);
}

process.on('SIGINT', () => void cleanup(0));
process.on('SIGTERM', () => void cleanup(0));

if (smokeTest) {
  let output = '';
  serverChild.stdout?.on('data', (chunk) => {
    const text = chunk.toString();
    output += text;
    process.stdout.write(text);
  });
  serverChild.stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    output += text;
    process.stderr.write(text);
  });

  const deadline = Date.now() + 20000;
  let passed = false;
  while (Date.now() < deadline) {
    if (output.includes('Smart Attendance backend server listening')) {
      const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
      const body = await res.json();
      console.log('SMOKE /health/ready:', res.status, JSON.stringify(body));
      passed = res.status === 200;
      break;
    }
    if (serverChild.exitCode !== null) {
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  await cleanup(passed ? 0 : 1);
} else {
  serverChild.once('exit', (code) => {
    void cleanup(code ?? 0);
  });
}
