export const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const REPO = 'https://github.com/diogorainhalopes/atahon';
export const DOWNLOAD = `${REPO}/releases/latest`;

/** The guide in reading order. The menu and the previous and next links follow it. */
export const groups = [
  {
    title: 'Start here',
    pages: [
      { label: 'Overview', href: '/docs/' },
      { label: 'Quick start', href: '/docs/quick-start/' },
    ],
  },
  {
    title: 'Using Atahon',
    pages: [
      { label: 'Extensions', href: '/docs/extensions/' },
      { label: 'Your library', href: '/docs/library/' },
      { label: 'Reading', href: '/docs/reading/' },
      { label: 'Downloads', href: '/docs/downloads/' },
    ],
  },
  { title: 'For developers', pages: [{ label: 'How it works', href: '/docs/how-it-works/' }] },
];

export const pages = groups.flatMap((group) => group.pages);

export const isHere = (href: string, path: string) => path.replace(/\/$/, '') === `${base}${href}`.replace(/\/$/, '');
