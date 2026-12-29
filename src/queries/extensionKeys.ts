/** Apart from the hooks, so shared components can read what is installed without loading the database. */
export const extensionKeys = {
  all: ['extensions'] as const,
  installed: () => [...extensionKeys.all, 'installed'] as const,
  repos: () => [...extensionKeys.all, 'repos'] as const,
  index: (repoUrl: string) => [...extensionKeys.all, 'index', repoUrl] as const,
  signers: () => [...extensionKeys.all, 'signers'] as const,
  merged: () => [...extensionKeys.all, 'merged'] as const,
};
