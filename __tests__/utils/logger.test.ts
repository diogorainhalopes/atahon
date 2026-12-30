import { Logger } from '@utils/logger';

const spies = {
  log: jest.spyOn(console, 'log').mockImplementation(() => {}),
  warn: jest.spyOn(console, 'warn').mockImplementation(() => {}),
  error: jest.spyOn(console, 'error').mockImplementation(() => {}),
};
const dev = global as unknown as { __DEV__: boolean };
const logged = () => spies.error.mock.calls.flat().join(' ');

beforeEach(() => {
  jest.clearAllMocks();
  dev.__DEV__ = false;
});
afterAll(() => {
  dev.__DEV__ = true;
  jest.restoreAllMocks();
});

it('writes only warnings and errors in a release', () => {
  Logger.debug('A', 'x');
  Logger.info('A', 'x');
  expect(spies.log).not.toHaveBeenCalled();
  Logger.warn('A', 'x');
  Logger.error('A', 'x');
  expect(spies.warn).toHaveBeenCalledWith('[Atahon][A]', 'x');
  expect(spies.error).toHaveBeenCalledWith('[Atahon][A]', 'x');
});

it('leaves out addresses in a release, but says which site it was', () => {
  Logger.error('A', 'Failed: https://site.example/manga/secret?page=2', new Error('No answer from "https://cdn.example/secret/1.jpg"'));
  expect(logged()).toContain('https://site.example/…');
  expect(logged()).toContain('No answer from "https://cdn.example/…"');
  expect(logged()).toMatch(/\n\s+at /);
  expect(logged()).not.toContain('secret');
});

it('leaves out the values of a database query that failed, but keeps its cause', () => {
  const error = new Error('Failed query: insert into chapter values (?, ?)\nparams: /manga/secret,A title\n at secret', {
    cause: new Error('UNIQUE constraint failed'),
  });
  Logger.error('A', error);
  expect(logged()).toContain('Failed query: insert into chapter');
  expect(logged()).toContain('Caused by: Error: UNIQUE constraint failed');
  expect(logged()).not.toMatch(/secret|title/);
});

it('writes everything in development', () => {
  dev.__DEV__ = true;
  const error = new Error('https://site.example/manga');
  Logger.debug('A', 'https://site.example/manga');
  Logger.error('A', error);
  expect(spies.log).toHaveBeenCalledWith('[Atahon][A]', 'https://site.example/manga');
  expect(spies.error).toHaveBeenCalledWith('[Atahon][A]', error);
});
