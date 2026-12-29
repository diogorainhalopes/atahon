import { sourceTrouble } from '@/library/sourceTrouble';

const DAY = 86_400;
const failing = (days: number) => ({ sourceId: 'a', failingSince: 1000, failedAt: 1000 + days * DAY });
const installed = new Set(['a']);

it('waits three days before it calls a source broken', () => {
  expect(sourceTrouble({ sourceId: 'a', failingSince: null, failedAt: null }, installed)).toBeNull();
  expect(sourceTrouble(failing(2.9), installed)).toBeNull();
  expect(sourceTrouble(failing(5.5), installed)).toEqual({ kind: 'failing', days: 5 });
});

it('knows a missing extension, but not before the extensions are loaded', () => {
  expect(sourceTrouble({ ...failing(0), sourceId: 'gone' }, installed)).toEqual({ kind: 'missing' });
  expect(sourceTrouble({ ...failing(0), sourceId: 'gone' }, undefined)).toBeNull();
});
