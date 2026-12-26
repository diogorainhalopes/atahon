import type { ImageMetadata } from 'astro';

const files = import.meta.glob<{ default: ImageMetadata }>('./assets/screens/*.webp', { eager: true });

/** Captures of the app, by file name. */
export function screen(name: string): ImageMetadata {
  const file = files[`./assets/screens/${name}.webp`];
  if (!file) throw new Error(`No screenshot called "${name}" in src/assets/screens`);
  return file.default;
}
