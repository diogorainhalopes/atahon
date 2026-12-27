import { compareSigner, formatSigner } from '../../src/utils/signer';

it('shows a signer in groups of four', () => expect(formatSigner('9add655a78')).toBe('9add 655a 78'));

it.each([
  ['9add655a', 'same'],
  ['9A:DD:65:5A', 'same'],
  ['0badc0de', 'different'],
  ['', 'different'],
  [undefined, 'unknown'],
])('compares it with the published key %j', (published, expected) =>
  expect(compareSigner('9add655a', published)).toBe(expected),
);
