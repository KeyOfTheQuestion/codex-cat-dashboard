import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { restoreDashboardDevices, restoreMappings } from './adb-dashboard.mjs';

const [adb, initialTransport, deviceSerial, ...selectedPorts] = process.argv.slice(2);
const watchAll = initialTransport === '--all';
const ports = watchAll ? process.argv.slice(4) : selectedPorts;
const endpoints = ports.map(port => `tcp:${port}`);
const exec = promisify(execFile);
let preferredTransport = initialTransport;

async function runAdb(...args) {
  try {
    const { stdout } = await exec(adb, args, { timeout: 3_000 });
    return stdout;
  } catch {
    return null;
  }
}

async function restoreReverse() {
  const output = await runAdb('devices');
  if (output === null) {
    return;
  }
  const transports = output.split('\n').map(line => line.trim().split(/\s+/))
    .filter(([, state]) => state === 'device').map(([transport]) => transport);
  if (transports.includes(preferredTransport)) {
    transports.splice(transports.indexOf(preferredTransport), 1);
    transports.unshift(preferredTransport);
  }
  for (const transport of transports) {
    // The selected phone can reappear with a new wireless address or USB transport.
    const serial = await runAdb('-s', transport, 'shell', 'getprop', 'ro.serialno');
    if (serial?.trim() !== deviceSerial) {
      continue;
    }
    preferredTransport = transport;
    await restoreMappings(runAdb, transport, endpoints);
    return;
  }
  if (preferredTransport.includes(':') && !transports.includes(preferredTransport)) {
    await runAdb('connect', preferredTransport);
  }
}

const restore = watchAll ? () => restoreDashboardDevices(runAdb, endpoints) : restoreReverse;
while (true) {
  await restore();
  await delay(5_000);
}
