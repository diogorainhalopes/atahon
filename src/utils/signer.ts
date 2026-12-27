/** The SHA-256 of a signer in groups of four, so two of them can be compared by eye. */
export const formatSigner = (signer: string): string =>
  signer
    .split(',')
    .map((hash) => hash.match(/.{1,4}/g)?.join(' ') ?? hash)
    .join(', ');

/** Compares a signer with the key a repository publishes, which may have capitals and colons. */
export function compareSigner(signer: string, published?: string): 'same' | 'different' | 'unknown' {
  if (published == null) return 'unknown';
  return published.replace(/[^a-z0-9]/gi, '').toLowerCase() === signer ? 'same' : 'different';
}
