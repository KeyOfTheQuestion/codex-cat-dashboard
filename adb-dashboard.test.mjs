import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreDashboardDevices } from './adb-dashboard.mjs';

test('restores only authorized dashboard phones, including a phone added on a later scan', async () => {
  const phones = new Map([
    ['first', { serial: 'first', hasDashboard: true, mapping: false }],
    ['first.local:12345', { serial: 'first', hasDashboard: true, mapping: false }],
    ['unrelated', { serial: 'unrelated', hasDashboard: false, mapping: false }],
  ]);
  let devices = [
    'first.local:12345 device product:p model:m device:d transport_id:1',
    'first device usb:2 product:p model:m device:d transport_id:2',
    'unrelated device usb:3 product:p model:m device:d transport_id:3',
    'untrusted unauthorized usb:4 transport_id:4',
  ];
  const restored = [];

  async function runAdb(...args) {
    if (args[0] === 'devices') {
      return `List of devices attached\n${devices.join('\n')}\n`;
    }
    assert.equal(args[0], '-s');
    const phone = phones.get(args[1]);
    assert.ok(phone, `ADB command sent to an unavailable device: ${args[1]}`);
    switch (args.slice(2).join(' ')) {
      case 'shell getprop ro.serialno':
        return `${phone.serial}\n`;
      case 'shell pm path local.codex.display':
        return phone.hasDashboard ? 'package:/data/app/dashboard/base.apk\n' : null;
      case 'reverse --list':
        return phone.mapping ? 'UsbFfs tcp:8765 tcp:8765\n' : '\n';
      case 'reverse tcp:8765 tcp:8765':
        restored.push(args[1]);
        phone.mapping = true;
        return '8765\n';
      default:
        assert.fail(`Unexpected ADB command: ${args.join(' ')}`);
    }
  }

  await restoreDashboardDevices(runAdb, ['tcp:8765']);
  assert.deepEqual(restored, ['first']);

  devices = devices.concat('new-phone device usb:5 product:p model:m device:d transport_id:5');
  phones.set('new-phone', { serial: 'new-phone', hasDashboard: true, mapping: false });
  await restoreDashboardDevices(runAdb, ['tcp:8765']);
  assert.deepEqual(restored, ['first', 'new-phone']);

  phones.get('first').mapping = false;
  await restoreDashboardDevices(runAdb, ['tcp:8765']);
  assert.deepEqual(restored, ['first', 'new-phone', 'first']);
});
