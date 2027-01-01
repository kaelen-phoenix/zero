export interface StationWait {
  timeoutMs: number;
  pollMs?: number;
  /** Tests inject it; by default a real timer. */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Reads until there is an answer (anything but `undefined`) or the limit passes, and then gives `undefined`. It reads
 * before the first sleep and once more after the last one, which is cut to the time left. What was waited is the sum
 * of the steps, not the clock.
 */
export async function waitFor<T>(read: () => T | undefined, wait: StationWait): Promise<T | undefined> {
  const sleep = wait.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const pollMs = wait.pollMs ?? 1000;
  let waited = 0;
  for (;;) {
    const answer = read();
    if (answer !== undefined) return answer;
    if (waited >= wait.timeoutMs) return undefined;
    const step = Math.min(pollMs, wait.timeoutMs - waited);
    await sleep(step);
    waited += step;
  }
}
