import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import * as FileSystem from 'expo-file-system/legacy';
import { ArrowsClockwise, FolderOpen, LinkBreak, WarningCircle } from 'phosphor-react-native';

import { colors } from '@theme/colors';
import { typography, fontFamily } from '@theme/typography';
import { radius, spacing } from '@theme/spacing';
import { typeScale } from '@theme/typeScale';
import { useSyncStore } from '@stores/syncStore';
import { runSync } from '@/sync/syncEngine';
import { folderDisplayName, formatSyncTime } from '@/sync/display';

export default function SyncSettingsScreen() {
  const queryClient = useQueryClient();
  const {
    deviceName,
    setDeviceName,
    folderUri,
    setFolder,
    disconnect,
    remoteDevices,
    lastExportAt,
    lastError,
  } = useSyncStore();
  const [syncing, setSyncing] = useState(false);

  async function handleChooseFolder() {
    const permission =
      await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (permission.granted) {
      setFolder(permission.directoryUri);
    }
  }

  async function handleSyncNow() {
    setSyncing(true);
    try {
      await runSync(queryClient, { force: true });
    } finally {
      setSyncing(false);
    }
  }

  function handleDisconnect() {
    Alert.alert(
      'Disconnect sync folder?',
      'This device stops syncing. Your library and the files in the folder are untouched.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Disconnect', style: 'destructive', onPress: disconnect },
      ],
    );
  }

  const devices = Object.values(remoteDevices);

  return (
    <>
      <Stack.Screen options={{ title: 'Sync' }} />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {!folderUri ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Setup</Text>
            <View style={styles.sectionCard}>
              <View style={styles.hint}>
                <Text style={styles.hintText}>
                  Pick a folder that you share between your devices with a sync tool like
                  Syncthing, Nextcloud, or Drive. Atahon keeps your library, reading progress,
                  history, and categories in sync through it — no account needed. It also works
                  as a backup.
                </Text>
              </View>
              <View style={styles.divider} />
              <TouchableOpacity style={styles.actionRow} onPress={handleChooseFolder} activeOpacity={0.7}>
                <FolderOpen size={20} color={colors.accent.DEFAULT} />
                <Text style={styles.actionText}>Choose sync folder</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>This device</Text>
              <View style={styles.sectionCard}>
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>Folder</Text>
                  <Text style={styles.rowValue} numberOfLines={1}>
                    {folderDisplayName(folderUri)}
                  </Text>
                </View>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>Device name</Text>
                  <TextInput
                    style={styles.nameInput}
                    value={deviceName}
                    onChangeText={setDeviceName}
                    placeholder="My device"
                    placeholderTextColor={colors.text.muted}
                  />
                </View>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>Last export</Text>
                  <Text style={styles.rowValue}>{formatSyncTime(lastExportAt)}</Text>
                </View>
              </View>
            </View>

            {lastError && (
              <View style={styles.errorCard}>
                <WarningCircle size={18} color={colors.status.error} />
                <Text style={styles.errorText}>{lastError}</Text>
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Other devices</Text>
              <View style={styles.sectionCard}>
                {devices.length === 0 ? (
                  <View style={styles.hint}>
                    <Text style={styles.hintText}>
                      No other devices found yet. Set up Atahon with this same folder on your
                      other device, then sync there once.
                    </Text>
                  </View>
                ) : (
                  devices.map((device, index) => (
                    <View key={device.deviceId}>
                      {index > 0 && <View style={styles.divider} />}
                      <View style={styles.row}>
                        <Text style={styles.rowLabel}>{device.deviceName}</Text>
                        <Text style={styles.rowValue}>
                          Imported {formatSyncTime(device.lastImportedAt)}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionCard}>
                <TouchableOpacity
                  style={styles.actionRow}
                  onPress={handleSyncNow}
                  disabled={syncing}
                  activeOpacity={0.7}
                >
                  {syncing ? (
                    <ActivityIndicator size="small" color={colors.accent.DEFAULT} />
                  ) : (
                    <ArrowsClockwise size={20} color={colors.accent.DEFAULT} />
                  )}
                  <Text style={styles.actionText}>{syncing ? 'Syncing…' : 'Sync now'}</Text>
                </TouchableOpacity>
                <View style={styles.divider} />
                <TouchableOpacity style={styles.actionRow} onPress={handleDisconnect} activeOpacity={0.7}>
                  <LinkBreak size={20} color={colors.status.error} />
                  <Text style={[styles.actionText, { color: colors.status.error }]}>
                    Disconnect folder
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
    backgroundColor: colors.background.DEFAULT,
  },
  content: {
    padding: spacing[4],
    gap: spacing[5],
    paddingBottom: spacing[6],
  },
  section: {
    gap: spacing[2],
  },
  sectionTitle: {
    ...typeScale.label,
    color: colors.text.muted,
    textTransform: 'uppercase',
  },
  sectionCard: {
    backgroundColor: colors.background.card,
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    gap: spacing[3],
  },
  rowLabel: {
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.medium,
    color: colors.text.primary,
  },
  rowValue: {
    flexShrink: 1,
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.regular,
    color: colors.text.secondary,
  },
  nameInput: {
    minWidth: 120,
    textAlign: 'right',
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.regular,
    color: colors.text.primary,
    padding: 0,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border.subtle,
  },
  hint: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  hintText: {
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.regular,
    color: colors.text.muted,
    lineHeight: 20,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  actionText: {
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.medium,
    color: colors.accent.DEFAULT,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
    padding: spacing[3],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.status.error,
    backgroundColor: colors.background.card,
  },
  errorText: {
    flex: 1,
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.regular,
    color: colors.status.error,
  },
});
