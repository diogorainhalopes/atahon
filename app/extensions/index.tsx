import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { CaretRight, MagnifyingGlass } from 'phosphor-react-native';

import { colors } from '@theme/colors';
import { typography, fontFamily } from '@theme/typography';
import { radius, spacing } from '@theme/spacing';
import { typeScale } from '@theme/typeScale';
import type { ExtensionInfo } from '@/types/extensions';
import {
  useMergedExtensions,
  useInstallExtension,
  useUninstallExtension,
  useRepos,
} from '@queries/extensions';
import { useSourceStore } from '@stores/sourceStore';

// ─── ExtensionRow ─────────────────────────────────────────────────────────────

interface ExtensionRowProps {
  item: ExtensionInfo;
  installing: boolean;
  enabledCount: number;
  onInstall: () => void;
  onUninstall: () => void;
  onPress: () => void;
}

function ExtensionRow({ item, installing, enabledCount, onInstall, onUninstall, onPress }: ExtensionRowProps) {
  const [imageError, setImageError] = useState(false);
  const initial = item.name.charAt(0).toUpperCase();

  const actionLabel = item.hasUpdate ? 'Update' : item.installed ? 'Uninstall' : 'Install';
  const actionColor = item.hasUpdate
    ? colors.status.info
    : item.installed
      ? colors.status.error
      : colors.accent.DEFAULT;

  function handleAction() {
    if (item.installed && !item.hasUpdate) {
      onUninstall();
    } else {
      onInstall();
    }
  }

  const metaText = item.installed
    ? `${item.lang.toUpperCase()} • v${item.versionName} • ${enabledCount}/${item.sources.length} sources enabled`
    : `${item.lang.toUpperCase()} • v${item.versionName} • ${item.sources.length} source${item.sources.length !== 1 ? 's' : ''}`;

  const Wrapper = item.installed ? TouchableOpacity : View;

  return (
    <Wrapper style={styles.row} onPress={item.installed ? onPress : undefined} activeOpacity={0.7}>
      {item.iconUrl && !imageError ? (
        <Image
          source={{ uri: item.iconUrl }}
          style={styles.rowIcon}
          contentFit="contain"
          onError={() => setImageError(true)}
        />
      ) : (
        <View style={styles.rowIcon}>
          <Text style={styles.rowIconText}>{initial}</Text>
        </View>
      )}

      <View style={styles.rowCenter}>
        <View style={styles.rowNameLine}>
          <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
          {item.isNsfw && (
            <View style={styles.nsfwBadge}>
              <Text style={styles.nsfwText}>18+</Text>
            </View>
          )}
        </View>
        <Text style={styles.rowMeta}>{metaText}</Text>
      </View>

      <TouchableOpacity
        style={[styles.actionBtn, { borderColor: actionColor }]}
        onPress={handleAction}
        disabled={installing}
        activeOpacity={0.7}
      >
        {installing ? (
          <ActivityIndicator size="small" color={actionColor} />
        ) : (
          <Text style={[styles.actionText, { color: actionColor }]}>{actionLabel}</Text>
        )}
      </TouchableOpacity>

      {item.installed && (
        <CaretRight size={18} color={colors.text.muted} />
      )}
    </Wrapper>
  );
}

// ─── ExtensionsScreen ─────────────────────────────────────────────────────────

export default function ExtensionsScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [installingPkg, setInstallingPkg] = useState<string | null>(null);

  const { data: repos = [] } = useRepos();
  const { data: extensions, isLoading, isError, failedRepos, retryFailed } =
    useMergedExtensions(repos);
  const installMutation = useInstallExtension();
  const uninstallMutation = useUninstallExtension();
  const enabledSourceIds = useSourceStore((s) => s.enabledSourceIds);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return extensions;
    return extensions.filter(
      (e) => e.name.toLowerCase().includes(q) || e.lang.toLowerCase().includes(q),
    );
  }, [extensions, search]);

  const sections = useMemo(() => {
    const updates = filtered.filter((e) => e.hasUpdate);
    const installed = filtered.filter((e) => e.installed && !e.hasUpdate);
    const available = filtered.filter((e) => !e.installed);
    return [
      ...(updates.length > 0 ? [{ title: `UPDATES (${updates.length})`, data: updates }] : []),
      ...(installed.length > 0 ? [{ title: `INSTALLED (${installed.length})`, data: installed }] : []),
      ...(available.length > 0 ? [{ title: `AVAILABLE (${available.length})`, data: available }] : []),
    ];
  }, [filtered]);

  async function handleInstall(item: ExtensionInfo) {
    setInstallingPkg(item.pkgName);
    try {
      await installMutation.mutateAsync({ apkUrl: item.apkUrl, pkgName: item.pkgName });
      router.push({ pathname: '/extensions/[pkgName]', params: { pkgName: item.pkgName, iconUrl: item.iconUrl } });
    } finally {
      setInstallingPkg(null);
    }
  }

  async function handleUninstall(item: ExtensionInfo) {
    setInstallingPkg(item.pkgName);
    try {
      await uninstallMutation.mutateAsync(item.pkgName);
    } finally {
      setInstallingPkg(null);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Extensions' }} />
      <View style={styles.container}>
        <View style={styles.searchBar}>
          <MagnifyingGlass size={16} color={colors.text.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search extensions..."
            placeholderTextColor={colors.text.muted}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {isLoading && (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent.DEFAULT} />
          </View>
        )}

        {isError && !isLoading && (
          <View style={styles.center}>
            <Text style={styles.errorText}>Could not read installed extensions</Text>
          </View>
        )}

        {!isLoading && !isError && (
          <SectionList
            sections={sections}
            keyExtractor={(item) => item.pkgName}
            renderItem={({ item }) => (
              <ExtensionRow
                item={item}
                installing={installingPkg === item.pkgName}
                enabledCount={item.sources.filter((s) => enabledSourceIds.includes(s.id)).length}
                onInstall={() => handleInstall(item)}
                onUninstall={() => handleUninstall(item)}
                onPress={() => router.push({ pathname: '/extensions/[pkgName]', params: { pkgName: item.pkgName, iconUrl: item.iconUrl } })}
              />
            )}
            renderSectionHeader={({ section }) => (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
              </View>
            )}
            ListHeaderComponent={
              failedRepos.length > 0 ? (
                <View style={styles.notice}>
                  <Text style={styles.noticeText}>
                    Could not load {failedRepos.map((r) => r.name).join(', ')}
                  </Text>
                  <TouchableOpacity
                    style={styles.noticeButton}
                    onPress={retryFailed}
                    accessibilityRole="button"
                    activeOpacity={0.7}
                  >
                    <Text style={styles.noticeAction}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={styles.emptyText}>
                  {search ? 'No extensions match your search' : 'No extensions found'}
                </Text>
              </View>
            }
            contentContainerStyle={styles.listContent}
            stickySectionHeadersEnabled={false}
          />
        )}
      </View>
    </>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.DEFAULT,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    margin: spacing[4],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    backgroundColor: colors.surface.DEFAULT,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
  },
  searchInput: {
    flex: 1,
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.regular,
    color: colors.text.primary,
  },
  listContent: {
    paddingBottom: spacing[8],
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing[4],
    paddingLeft: spacing[4],
    backgroundColor: colors.surface.DEFAULT,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.status.warning,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.regular,
    color: colors.text.primary,
  },
  noticeButton: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
  },
  noticeAction: {
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.semibold,
    color: colors.accent.DEFAULT,
  },
  sectionHeader: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[4],
    paddingBottom: spacing[1.5],
  },
  sectionTitle: {
    ...typeScale.label,
    color: colors.text.muted,
    textTransform: 'uppercase',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    gap: spacing[3],
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    backgroundColor: colors.accent.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconText: {
    fontSize: typography.sizes.lg,
    fontFamily: fontFamily.bold,
    color: colors.accent.DEFAULT,
  },
  rowCenter: {
    flex: 1,
    gap: 2,
  },
  rowNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  rowName: {
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.semibold,
    color: colors.text.primary,
    flexShrink: 1,
  },
  nsfwBadge: {
    backgroundColor: colors.status.error,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radius.sm,
  },
  nsfwText: {
    fontSize: typography.sizes.xs,
    fontFamily: fontFamily.bold,
    color: '#fff',
  },
  rowMeta: {
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.regular,
    color: colors.text.secondary,
  },
  actionBtn: {
    minWidth: 72,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.medium,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing[10],
  },
  emptyText: {
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.regular,
    color: colors.text.muted,
  },
  errorText: {
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.regular,
    color: colors.status.error,
  },
});
