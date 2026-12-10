export async function restoreMappings(runAdb, transport, endpoints) {
  const selector = ['-s', transport];
  const mappings = await runAdb(...selector, 'reverse', '--list');
  if (mappings === null) {
    return false;
  }

  const lines = mappings.split('\n');
  let restored = true;
  for (const endpoint of endpoints) {
    const hasMapping = lines.some(line => {
      const [, source, destination] = line.trim().split(/\s+/);
      return source === endpoint && destination === endpoint;
    });
    if (!hasMapping && await runAdb(...selector, 'reverse', endpoint, endpoint) === null) {
      restored = false;
    }
  }
  return restored;
}

export async function restoreDashboardDevices(runAdb, endpoints) {
  const output = await runAdb('devices', '-l');
  if (output === null) {
    return;
  }

  const devices = output.split('\n').map(line => line.trim().split(/\s+/))
    .filter(([, state]) => state === 'device');
  // One phone can be connected over USB and Wi-Fi at the same time.
  const usb = ([, , ...details]) => details.some(detail => detail.startsWith('usb:'));
  devices.sort((first, second) => Number(usb(second)) - Number(usb(first)));
  const restored = new Set();
  for (const [transport] of devices) {
    const serial = (await runAdb('-s', transport, 'shell', 'getprop', 'ro.serialno'))?.trim();
    const device = serial || transport;
    if (restored.has(device)) {
      continue;
    }
    const apk = await runAdb('-s', transport, 'shell', 'pm', 'path', 'local.codex.display');
    if (apk?.startsWith('package:') && await restoreMappings(runAdb, transport, endpoints)) {
      restored.add(device);
    }
  }
}
