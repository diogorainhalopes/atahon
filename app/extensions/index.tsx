import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Database, PuzzlePiece, WarningCircle } from '@icons';
import { color, space } from '@theme';
import { Banner, Button, EmptyState, IconButton, ListRow, RowsSkeleton, SearchField, SectionTitle, showToast, TopBar } from '@ui';
import { SourceIcon } from '@components/SourceIcon';
import { TrustDialog } from '@components/TrustDialog';
import type { ExtensionInfo } from '@/types/extensions';
import { useInstallExtension, useMergedExtensions, useRepos, useTrustSigner } from '@queries/extensions';
import { useSourceStore } from '@stores/sourceStore';
import { plural } from '@utils/format';
import { Logger } from '@utils/logger';
import { compareSigner } from '@utils/signer';

const NO_REPOS: never[] = [];

type InstallRequest = { extension: ExtensionInfo; signer: string };
type Item = { key: string; title: string; count: number } | { key: string; extension: ExtensionInfo };

export default function ExtensionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [installing, setInstalling] = useState<Set<string>>(new Set());
  /** Why the last install of an extension failed, by package name. */
  const [failures, setFailures] = useState<Record<string, string>>({});
  const { data: repos, isLoading: reposLoading } = useRepos();
  const { data: extensions, isLoading, isError, failedRepos, retryFailed } = useMergedExtensions(repos ?? NO_REPOS);
  const install = useInstallExtension();
  const trust = useTrustSigner();
  const [asking, setAsking] = useState<InstallRequest | null>(null);
  const enabledIds = useSourceStore((s) => s.enabledSourceIds);

  const items = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const found = extensions.filter(
      (e) => !wanted || e.name.toLowerCase().includes(wanted) || e.lang.toLowerCase() === wanted,
    );
    const group = (title: string, members: ExtensionInfo[]): Item[] =>
      members.length === 0
        ? []
        : [{ key: title, title, count: members.length }, ...members.map((extension) => ({ key: extension.pkgName, extension }))];
    return [
      ...group('Updates', found.filter((e) => e.hasUpdate)),
      ...group('Installed', found.filter((e) => e.installed && !e.hasUpdate)),
      ...group('Available', found.filter((e) => !e.installed)),
    ];
  }, [extensions, search]);

  const open = (ext: ExtensionInfo) =>
    router.push({ pathname: '/extensions/[pkgName]', params: { pkgName: ext.pkgName, iconUrl: ext.iconUrl } });

  const handleInstall = async (ext: ExtensionInfo) => {
    setInstalling((before) => new Set(before).add(ext.pkgName));
    setFailures(({ [ext.pkgName]: _, ...others }) => others);
    try {
      let result = await install.mutateAsync(ext);
      // Adding a repository was the decision to trust it, so its own extensions need no question.
      if ('untrustedSigner' in result && compareSigner(result.untrustedSigner, ext.signingKey) === 'same') {
        const name = repos?.find((repo) => repo.url === ext.repoUrl)?.name ?? ext.name;
        await trust.mutateAsync({ signer: result.untrustedSigner, name });
        result = await install.mutateAsync(ext);
      }
      if ('untrustedSigner' in result) {
        setAsking({ extension: ext, signer: result.untrustedSigner });
        return;
      }
      // The sources of a new extension are off, and that screen is where they are turned on.
      if (!ext.installed) open(ext);
    } catch (e) {
      Logger.error('Extensions', 'Install failed:', e);
      const reason = e instanceof Error ? e.message : 'Something went wrong. Try again.';
      setFailures((before) => ({ ...before, [ext.pkgName]: reason }));
      showToast(`Could not install ${ext.name}`);
    } finally {
      setInstalling((before) => {
        const after = new Set(before);
        after.delete(ext.pkgName);
        return after;
      });
    }
  };

  const trustAndInstall = async ({ extension, signer }: InstallRequest) => {
    try {
      await trust.mutateAsync({ signer, name: extension.name });
      setAsking(null);
      handleInstall(extension);
    } catch (e) {
      Logger.error('Extensions', 'Trusting failed:', e);
      setAsking(null);
      showToast('Could not save your choice. Try again.');
    }
  };

  const renderExtension = (ext: ExtensionInfo) => {
    const enabled = ext.sources.filter((s) => enabledIds.includes(s.id)).length;
    const facts = [
      ext.lang.toUpperCase(),
      ext.trusted === false ? 'Off' : ext.installed ? `${enabled} of ${plural(ext.sources.length, 'source')} on` : plural(ext.sources.length, 'source'),
      ext.isNsfw && '18+',
    ];
    const canInstall = !ext.installed || ext.hasUpdate;
    return (
      <ListRow
        leading={<SourceIcon name={ext.name} uri={ext.iconUrl} />}
        title={ext.name}
        subtitle={failures[ext.pkgName] ?? facts.filter(Boolean).join(' · ')}
        subtitleLines={failures[ext.pkgName] ? 8 : 1}
        opens={ext.installed && !canInstall}
        onPress={ext.installed ? () => open(ext) : undefined}
        trailing={
          canInstall && (
            <Button
              compact
              kind={ext.hasUpdate ? 'solid' : 'soft'}
              label={ext.hasUpdate ? 'Update' : 'Install'}
              accessibilityLabel={`${ext.hasUpdate ? 'Update' : 'Install'} ${ext.name}`}
              loading={installing.has(ext.pkgName)}
              onPress={() => handleInstall(ext)}
            />
          )
        }
      />
    );
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Extensions">
        <IconButton icon={Database} label="Repositories" onPress={() => router.push('/extensions/repos')} />
      </TopBar>
      <SearchField label="Name or language code" value={search} onChangeText={setSearch} style={styles.search} />
      {failedRepos.length > 0 && (
        <Banner message={`Could not load ${failedRepos.map((r) => r.name).join(', ')}`}>
          <Button label="Retry" kind="plain" compact onPress={retryFailed} />
        </Banner>
      )}
      {isLoading || reposLoading ? (
        <RowsSkeleton rows={8} />
      ) : (
        <FlashList
          data={items}
          extraData={[installing, failures, enabledIds]}
          keyExtractor={(item) => item.key}
          getItemType={(item) => ('extension' in item ? 'extension' : 'title')}
          renderItem={({ item }) =>
            'extension' in item ? renderExtension(item.extension) : <SectionTitle title={item.title} count={item.count} />
          }
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            isError ? (
              <EmptyState icon={WarningCircle} title="Could not read your extensions" message="Close Atahon and open it again." />
            ) : search ? (
              <EmptyState title="No extension found" message="Try another name, or a language code such as EN." />
            ) : repos?.length ? (
              <EmptyState icon={PuzzlePiece} title="Nothing to install" message="Your repositories have no extensions to show right now." />
            ) : (
              <EmptyState
                icon={Database}
                title="Add a repository first"
                message="Repositories are lists of extensions. Atahon does not come with one."
                action={{ label: 'Add repository', onPress: () => router.push('/extensions/repos') }}
              />
            )
          }
          contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
        />
      )}
      <TrustDialog
        request={asking}
        confirmLabel={asking?.extension.installed ? 'Update' : 'Install'}
        loading={trust.isPending}
        onTrust={trustAndInstall}
        onClose={() => setAsking(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  search: { marginHorizontal: space.lg, marginVertical: space.sm },
});
