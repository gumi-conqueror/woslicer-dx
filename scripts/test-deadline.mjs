import { spawnSync } from 'node:child_process';

/** Test runners stop a run, a profile or a single test after this time. */
export const TEST_DEADLINE_MS = 10 * 60_000;
/** The deadline as messages show it. */
export const TEST_DEADLINE_TEXT = '10 minutes';

/**
 * Kills a child process and every process that it started. Outside Windows, the
 * child must be the leader of its process group: spawn it with `detached: true`.
 */
export function killProcessTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5_000,
    });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}
