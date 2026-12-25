const DAY = 86_400;

export function formatSize(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${Math.round((bytes / 1024 ** i) * 10) / 10} ${units[i]}`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** All dates in the database are Unix seconds. */
export function formatDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function startOfDay(seconds: number): number {
  return Math.floor(new Date(seconds * 1000).setHours(0, 0, 0, 0) / 1000);
}

function dayLabel(day: number, today: number): string {
  // Rounded, because a day is 23 or 25 hours long when the clocks change.
  const ago = Math.round((today - day) / DAY);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  const date = new Date(day * 1000);
  if (ago > 1 && ago < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  const sameYear = date.getFullYear() === new Date(today * 1000).getFullYear();
  return date.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: sameYear ? undefined : 'numeric' });
}

export interface DaySection<T> {
  title: string;
  data: T[];
}

/** Splits entries into days. The order of the entries is kept. */
export function groupByDay<T>(entries: T[], at: (entry: T) => number, now = Date.now() / 1000): DaySection<T>[] {
  const today = startOfDay(now);
  const days = new Map<number, T[]>();
  for (const entry of entries) {
    const day = startOfDay(at(entry));
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return [...days].map(([day, data]) => ({ title: dayLabel(day, today), data }));
}
