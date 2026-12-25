import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getReadingHistory,
  deleteHistoryEntry,
  clearAllHistory,
} from '@db/queries/reader';
import { pagedOptions } from './paged';

export const historyKeys = {
  all: ['history'] as const,
  list: () => [...historyKeys.all, 'list'] as const,
};

const historyList = pagedOptions(historyKeys.list(), getReadingHistory, (entry) => entry.historyId);

export function useReadingHistory() {
  return useInfiniteQuery(historyList);
}

export function useDeleteHistoryEntry() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteHistoryEntry,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: historyKeys.all });
    },
  });
}

export function useClearAllHistory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: clearAllHistory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: historyKeys.all });
    },
  });
}
