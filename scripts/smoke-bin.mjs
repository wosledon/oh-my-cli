import { spawnSync } from 'node:child_process';
import path from 'node:path';
import packageJson from '../package.json' with { type: 'json' };

const [platform, arch] = process.argv.slice(2);
if (!platform || !arch) throw new Error('Usage: node scripts/smoke-bin.mjs <platform> <arch>');
const executable = path.resolve('dist-bin', `omc-${platform}-${arch}${platform === 'win' ? '.exe' : ''}`);
for (const flag of ['--version', '--help']) {
  const result = spawnSync(executable, [flag], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
  if (result.error || result.status !== 0) {
    throw new Error(`${executable} ${flag} failed: ${result.error?.message ?? result.stderr ?? result.status}`);
  }
  if (flag === '--version' && result.stdout.trim() !== packageJson.version) {
    throw new Error(`${executable} reported ${result.stdout.trim()}, expected ${packageJson.version}`);
  }
}
console.log(`Smoke test passed: ${executable}`);
