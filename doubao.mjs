import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const file = process.env.CODEX_DISPLAY_DOUBAO_FILE ??
  join(homedir(), 'Library', 'Application Support', 'Codex Display', 'doubao-quota.json');

function quotaSnapshot({ remaining, used, updatedAt }) {
  if (![remaining, used].every(value => Number.isFinite(value) && value >= 0) ||
      !Number.isSafeInteger(updatedAt) || updatedAt <= 0 || updatedAt > 8.64e15) {
    throw new Error('豆包额度或采集时间无效。');
  }
  return { remaining, used, updatedAt };
}

export async function readDoubaoQuota() {
  try {
    return quotaSnapshot(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return undefined;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || !args.every(value => /^\d+(?:\.\d+)?$/.test(value))) {
      throw new Error('用法：node doubao.mjs 可用额度 未到期额度已用');
    }
    const [remaining, used] = args.map(Number);
    const quota = quotaSnapshot({ remaining, used, updatedAt: Date.now() });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    try {
      await writeFile(temporary, `${JSON.stringify(quota)}\n`, { mode: 0o600, flag: 'wx' });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
    console.log('已记录豆包额度，橘猫看板会在下次刷新时显示。');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
