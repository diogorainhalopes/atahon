const PREFIX = '[Atahon]';

/** The host stays, because it says which site had the problem. */
const clean = (text: string) =>
  text
    // A failed database query lists every value it was given, such as addresses and titles.
    .replace(/\nparams: [\s\S]*/, '')
    .replace(/(https?:\/\/[^\s/?#"'<>)]+)[^\s"'<>)]*/gi, '$1/…');

/** What may be in the log of a release, which can end up in a bug report: no address of what is read. */
export function withoutAddresses(value: unknown): unknown {
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) return value;
  if (!(value instanceof Error)) return clean(String(value));

  const { name, message, stack = '', cause } = value;
  // The stack starts with the message, which is cleaned on its own.
  const calls = stack.includes(message) ? stack.slice(stack.indexOf(message) + message.length) : '';
  const because = cause ? `\nCaused by: ${withoutAddresses(cause)}` : '';
  return `${name}: ${clean(message)}${clean(calls)}${because}`;
}

const inRelease = (args: unknown[]) => (__DEV__ ? args : args.map(withoutAddresses));

/* eslint-disable no-console -- the one place that writes to the console */
export const Logger = {
  /** Only in development, like `info`: together they tell what someone reads. */
  debug: (module: string, ...args: unknown[]) => {
    if (__DEV__) console.log(`${PREFIX}[${module}]`, ...args);
  },
  info: (module: string, ...args: unknown[]) => {
    if (__DEV__) console.log(`${PREFIX}[${module}]`, ...args);
  },
  warn: (module: string, ...args: unknown[]) => console.warn(`${PREFIX}[${module}]`, ...inRelease(args)),
  error: (module: string, ...args: unknown[]) => console.error(`${PREFIX}[${module}]`, ...inRelease(args)),
};
