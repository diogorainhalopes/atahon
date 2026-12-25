import { infiniteQueryOptions, type InfiniteData } from '@tanstack/react-query';

export const PAGE_SIZE = 100;

/**
 * A long list read from the database a page at a time. Rows can move while it is open (reading a
 * chapter puts it first), so a row seen on two pages is kept once.
 */
export function pagedOptions<T>(
  queryKey: readonly unknown[],
  read: (limit: number, offset: number) => Promise<T[]>,
  keyOf: (row: T) => number,
) {
  return infiniteQueryOptions({
    queryKey,
    queryFn: ({ pageParam }) => read(PAGE_SIZE, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last: T[], _pages, offset: number) =>
      last.length < PAGE_SIZE ? undefined : offset + PAGE_SIZE,
    select: (data: InfiniteData<T[], number>) => [
      ...new Map(data.pages.flat().map((row) => [keyOf(row), row])).values(),
    ],
    staleTime: 0,
  });
}
