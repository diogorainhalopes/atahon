import { useMemo } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExtensionBridge } from 'extension-bridge';
import type { ExtensionInfo, SourceInfo } from '@/types/extensions';
import type { ExtensionRepo } from '@db/schema';
import { useSourceStore } from '@stores/sourceStore';
import {
  addRepo,
  getAllRepos,
  removeRepo,
  toggleRepo,
} from '@db/queries/repos';
import {
  fetchRepoIndex,
  mergeExtensions,
  normalizeRepoUrl,
  repoFolder,
  repoNameFromUrl,
} from '@utils/repoIndex';

// ─── Query key namespace ──────────────────────────────────────────────────────

export const extensionKeys = {
  all: ['extensions'] as const,
  installed: () => [...extensionKeys.all, 'installed'] as const,
  repos: () => [...extensionKeys.all, 'repos'] as const,
  index: (repoUrl: string) => [...extensionKeys.all, 'index', repoUrl] as const,
  signers: () => [...extensionKeys.all, 'signers'] as const,
  merged: () => [...extensionKeys.all, 'merged'] as const,
};

// ─── Repo hooks ───────────────────────────────────────────────────────────────

export function useRepos() {
  return useQuery({
    queryKey: extensionKeys.repos(),
    queryFn: getAllRepos,
    staleTime: Infinity,
  });
}

export function useAddRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    /** Loads the index first, so an address that does not work is never saved. */
    mutationFn: async (input: string) => {
      const url = normalizeRepoUrl(input);
      const repos = await getAllRepos();
      if (repos.some((repo) => repoFolder(repo.url) === repoFolder(url))) {
        throw new Error('This repository URL is already in your list.');
      }
      const index = await fetchRepoIndex(url);
      queryClient.setQueryData(extensionKeys.index(url), index);
      return addRepo(url, index.name ?? repoNameFromUrl(url));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: extensionKeys.repos() });
      queryClient.invalidateQueries({ queryKey: extensionKeys.merged() });
    },
  });
}

export function useRemoveRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => removeRepo(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: extensionKeys.repos() });
      queryClient.invalidateQueries({ queryKey: extensionKeys.merged() });
    },
  });
}

export function useToggleRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) => toggleRepo(id, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: extensionKeys.repos() });
      queryClient.invalidateQueries({ queryKey: extensionKeys.merged() });
    },
  });
}

// ─── Installed extension hooks ────────────────────────────────────────────────

export function useInstalledExtensions() {
  return useQuery({
    queryKey: extensionKeys.installed(),
    queryFn: () => ExtensionBridge.getInstalledExtensions(),
    staleTime: 30_000,
  });
}

/** The sources that are installed and turned on. */
export function useEnabledSources(): { data: SourceInfo[]; isLoading: boolean } {
  const { data: extensions, isLoading } = useInstalledExtensions();
  const enabledIds = useSourceStore((s) => s.enabledSourceIds);
  const data = useMemo(
    () => (extensions ?? []).flatMap((ext) => ext.sources).filter((source) => enabledIds.includes(source.id)),
    [extensions, enabledIds],
  );
  return { data, isLoading };
}

export function useInstallExtension() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ apkUrl, pkgName, versionCode, signingKey }: ExtensionInfo) =>
      ExtensionBridge.installExtension(apkUrl, pkgName, versionCode, signingKey),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: extensionKeys.installed() });
    },
  });
}

export function useUninstallExtension() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pkgName: string) => ExtensionBridge.uninstallExtension(pkgName),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: extensionKeys.installed() });
    },
  });
}

// ─── Trusted signers ──────────────────────────────────────────────────────────

export function useTrustedSigners() {
  return useQuery({
    queryKey: extensionKeys.signers(),
    queryFn: () => ExtensionBridge.getTrustedSigners(),
    staleTime: Infinity,
  });
}

function useSignerChange<T>(mutationFn: (variables: T) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: extensionKeys.signers() }),
        queryClient.invalidateQueries({ queryKey: extensionKeys.installed() }),
      ]),
  });
}

export const useTrustSigner = () =>
  useSignerChange(({ signer, name }: { signer: string; name: string }) => ExtensionBridge.trustSigner(signer, name));

export const useRevokeSigner = () => useSignerChange((signer: string) => ExtensionBridge.revokeSigner(signer));

// ─── Merged list (installed + available from all repos) ───────────────────────

/**
 * Installed extensions plus everything the repositories offer. A repository
 * that is slow or fails never hides the others; enabled ones that failed are
 * returned in `failedRepos`.
 */
export function useMergedExtensions(repos: ExtensionRepo[]): {
  data: ExtensionInfo[];
  isLoading: boolean;
  isError: boolean;
  failedRepos: ExtensionRepo[];
  retryFailed: () => void;
} {
  const installedQuery = useInstalledExtensions();

  // Disabled repos are fetched too, for details of extensions installed from them.
  const indexQueries = useQueries({
    queries: repos.map((repo) => ({
      queryKey: extensionKeys.index(repo.url),
      queryFn: () => fetchRepoIndex(repo.url),
      staleTime: 5 * 60 * 1000,
    })),
  });

  // Rebuilt only when a query delivers something new: an index has ~1,800 entries.
  const version = [installedQuery, ...indexQueries].map((q) => q.dataUpdatedAt).join();
  const data = useMemo(
    () =>
      mergeExtensions(
        installedQuery.data ?? [],
        repos.map((repo, i) => ({
          url: repo.url,
          enabled: repo.enabled,
          extensions: indexQueries[i]?.data?.extensions ?? [],
        })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` stands for the query data
    [version, repos],
  );

  const failed = repos.flatMap((repo, i) =>
    repo.enabled && indexQueries[i]?.isError ? [{ repo, query: indexQueries[i] }] : [],
  );

  return {
    data,
    isLoading:
      installedQuery.isLoading || (data.length === 0 && indexQueries.some((q) => q.isLoading)),
    isError: installedQuery.isError,
    failedRepos: failed.map((f) => f.repo),
    retryFailed: () => failed.forEach((f) => f.query.refetch()),
  };
}
