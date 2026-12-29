import { createLimiter } from '@utils/limiter';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

it('runs a few at once, in order, and goes on after a failure', async () => {
  const run = createLimiter(2);
  const started: number[] = [];
  const finish: ((fail?: boolean) => void)[] = [];
  const task = (id: number) => () =>
    new Promise<number>((resolve, reject) => {
      started.push(id);
      finish[id] = (fail) => (fail ? reject(new Error('down')) : resolve(id));
    });
  const all = [0, 1, 2, 3].map((id) => run(task(id)).catch(() => -1));
  await settle();
  expect(started).toEqual([0, 1]);
  finish[1](true);
  await settle();
  expect(started).toEqual([0, 1, 2]);
  finish[0]();
  await settle();
  finish[2]();
  finish[3]();
  expect(await Promise.all(all)).toEqual([0, -1, 2, 3]);
});

it('never starts a task that was cancelled while it waited, and gives its place to the next', async () => {
  const run = createLimiter(1);
  let release = () => {};
  const first = run(() => new Promise<void>((resolve) => (release = resolve)));
  const cancel = new AbortController();
  const stale = jest.fn(async () => {});
  const fresh = jest.fn(async () => {});
  const second = run(stale, cancel.signal);
  const third = run(fresh);
  cancel.abort();
  await expect(second).rejects.toThrow('Cancelled');
  release();
  await Promise.all([first, third]);
  expect(stale).not.toHaveBeenCalled();
  expect(fresh).toHaveBeenCalled();
});
