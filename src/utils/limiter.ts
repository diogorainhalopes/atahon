/**
 * Runs at most `slots` tasks at once and queues the rest in order. A task whose signal is aborted
 * while it waits is never started.
 */
export function createLimiter(slots: number) {
  let free = slots;
  const waiting: (() => void)[] = [];

  function turn(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(new Error('Cancelled'));
    if (free > 0) {
      free--;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const start = () => {
        signal?.removeEventListener('abort', leave);
        resolve();
      };
      const leave = () => {
        waiting.splice(waiting.indexOf(start), 1);
        reject(new Error('Cancelled'));
      };
      signal?.addEventListener('abort', leave);
      waiting.push(start);
    });
  }

  return async function run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await turn(signal);
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}
