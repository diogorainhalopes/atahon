import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, space } from '@theme';
import { Banner, Button, Dialog, ListRow, Section, Segmented, Sheet, showToast, Text, TopBar } from '@ui';
import { pickLibrary, previewImport, runImport, savedCopyDate, saveLibrary, sendLibrary, undoReplace } from '@/library/libraryFile';
import { countLeft, loadSources, missingSources, rememberSources, useRestoreStore, type MissingSources } from '@/library/sourcesFromFile';
import type { LibraryFile } from '@/transfer/format';
import type { ImportSummary } from '@/transfer/plan';
import { formatDate, formatTime, plural } from '@utils/format';
import { Logger } from '@utils/logger';

const MODES = [
  { label: 'Add', value: 'add' },
  { label: 'Replace', value: 'replace' },
] as const;
type Mode = (typeof MODES)[number]['value'];

const EXPLAINED: Record<Mode, string> = {
  add: 'Adds what is missing here. Nothing is removed or marked unread.',
  replace: 'Makes your library the same as the one in the file.',
};

/** Lets the screen show that something is going on before the database keeps it busy. */
const nextFrame = () => new Promise((done) => setTimeout(done, 50));

function summaryLines(s: ImportSummary): string[] {
  if (!s.changes) return ['Everything in this file is already here'];
  const lines: [number, string][] = [
    [s.mangaAdded, `${s.mangaAdded} manga added`],
    [s.mangaRemoved, `${s.mangaRemoved} manga removed`],
    [s.chaptersRead, `${plural(s.chaptersRead, 'chapter')} marked read`],
    [s.chaptersUnread, `${plural(s.chaptersUnread, 'chapter')} marked unread`],
    [s.chaptersMoved, `${plural(s.chaptersMoved, 'chapter')} with another page, bookmark or date`],
    [s.bucketsAdded, `${plural(s.bucketsAdded, 'bucket')} added`],
    [s.bucketsRemoved, `${plural(s.bucketsRemoved, 'bucket')} removed`],
    [s.downloadsDeleted, `${plural(s.downloadsDeleted, 'downloaded chapter')} deleted`],
  ];
  const shown = lines.filter(([count]) => count > 0).map(([, line]) => line);
  return shown.length > 0 ? shown : ['Small changes to manga you already have'];
}

function replaceWarning({ mangaRemoved, downloadsDeleted }: ImportSummary): string {
  const leaving = mangaRemoved > 0 ? `${mangaRemoved} manga that ${mangaRemoved === 1 ? 'is' : 'are'} not in the file will be removed` : '';
  const files = downloadsDeleted > 0 ? `${plural(downloadsDeleted, 'downloaded chapter')} will be deleted` : '';
  const lost = [leaving, files].filter(Boolean).join(', and ');
  return `${lost ? `${lost}. ` : ''}You can undo this later, but deleted downloads do not come back.`;
}

/** Such as "1 repository and 2 extensions". Empty when nothing is missing. */
const sourcesLine = ({ repos, extensions }: MissingSources) =>
  [
    repos.length > 0 && (repos.length === 1 ? '1 repository' : `${repos.length} repositories`),
    extensions.length > 0 && plural(extensions.length, 'extension'),
  ]
    .filter(Boolean)
    .join(' and ');

export default function LibraryFileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<'save' | 'send' | 'pick' | 'import' | 'undo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ file: LibraryFile; summaries: Record<Mode, ImportSummary>; missing: MissingSources } | null>(null);
  const [mode, setMode] = useState<Mode>('add');
  const [asking, setAsking] = useState<'replace' | 'undo' | null>(null);
  const [copyDate, setCopyDate] = useState(savedCopyDate);
  const sourcesLeft = useRestoreStore(countLeft);

  useEffect(() => {
    loadSources();
  }, []);

  const run = async (what: NonNullable<typeof busy>, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    setError(null);
    try {
      await nextFrame();
      await work();
    } catch (e) {
      Logger.error('LibraryFile', `${what} failed:`, e);
      setPicked(null);
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
      setAsking(null);
      setCopyDate(savedCopyDate());
    }
  };

  const save = () =>
    run('save', async () => {
      if (await saveLibrary()) showToast('Library saved');
    });

  const pick = () =>
    run('pick', async () => {
      const file = await pickLibrary();
      if (!file) return;
      setMode('add');
      setPicked({ file, summaries: previewImport(file), missing: await missingSources(file) });
    });

  const importPicked = () =>
    run('import', async () => {
      if (!picked) return;
      await runImport(picked.file, mode);
      setPicked(null);
      showToast(mode === 'add' ? 'Added to your library' : 'Your library was replaced');
      await getSourcesBack(picked.file);
    });

  const getSourcesBack = async (file: LibraryFile) => {
    await rememberSources(file);
    if (countLeft(useRestoreStore.getState()) > 0) router.push('/settings/restore-sources');
  };

  /** For a file whose library is here already. */
  const skipToSources = () =>
    run('import', async () => {
      if (!picked) return;
      setPicked(null);
      await getSourcesBack(picked.file);
    });

  const undo = () =>
    run('undo', async () => {
      await undoReplace();
      showToast('Your library is back');
    });

  const summary = picked?.summaries[mode];
  const missing = picked ? sourcesLine(picked.missing) : '';

  return (
    <View style={styles.screen}>
      <TopBar title="Move or back up" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
        {error && <Banner message={error} />}
        <Section
          title="Export"
          note="The file has your manga, buckets, reading history, repositories and the names of your extensions. It is not encrypted. Downloads and settings are not in it."
        >
          <ListRow
            title="Save on this device"
            subtitle="Choose a folder, such as Downloads"
            onPress={save}
          />
          <ListRow
            title="Send to another device"
            subtitle="With Quick Share, Drive or another app"
            onPress={() => run('send', sendLibrary)}
          />
        </Section>
        <Section title="Import">
          <ListRow
            title={busy === 'pick' ? 'Reading the file…' : 'Choose a file'}
            subtitle="You see what changes before anything does"
            onPress={pick}
          />
          {sourcesLeft > 0 && (
            <ListRow
              title="Get your sources back"
              subtitle="Repositories and extensions from the last import"
              opens
              onPress={() => router.push('/settings/restore-sources')}
            />
          )}
          {copyDate !== null && (
            <ListRow
              title="Undo last replace"
              subtitle={`Go back to your library from ${formatDate(copyDate)}, ${formatTime(copyDate)}`}
              subtitleLines={2}
              onPress={() => setAsking('undo')}
            />
          )}
        </Section>
      </ScrollView>

      <Sheet
        visible={picked !== null && asking !== 'replace'}
        onClose={() => busy !== 'import' && setPicked(null)}
        title="Import this library?"
        footer={
          <>
            <Button label="Cancel" kind="soft" disabled={busy === 'import'} onPress={() => setPicked(null)} style={styles.wide} />
            <Button
              label={summary?.changes || !missing ? 'Import' : 'Continue'}
              loading={busy === 'import'}
              disabled={!summary?.changes && !missing}
              onPress={!summary?.changes ? skipToSources : mode === 'add' ? importPicked : () => setAsking('replace')}
              style={styles.wide}
            />
          </>
        }
      >
        {picked && summary && (
          <View style={styles.sheet}>
            <Text tone="muted">
              From {picked.file.device}, {formatDate(picked.file.exportedAt)}
            </Text>
            <Segmented label="How to import" options={MODES} value={mode} onChange={setMode} />
            <Text tone="muted">{EXPLAINED[mode]}</Text>
            <View style={styles.lines} accessibilityLiveRegion="polite">
              {summaryLines(summary).map((line) => (
                <Text key={line} variant="strong">
                  {line}
                </Text>
              ))}
            </View>
            {!!missing && <Text tone="muted">Next, you can get back {missing} from there.</Text>}
          </View>
        )}
      </Sheet>
      <Dialog
        visible={asking === 'replace' && picked !== null}
        onClose={() => busy !== 'import' && setAsking(null)}
        title="Replace your library?"
        message={picked ? replaceWarning(picked.summaries.replace) : undefined}
        confirm={{ label: 'Replace', kind: 'danger', loading: busy === 'import', onPress: importPicked }}
      />
      <Dialog
        visible={asking === 'undo'}
        onClose={() => busy !== 'undo' && setAsking(null)}
        title="Undo last replace?"
        message={
          copyDate === null
            ? undefined
            : `Your library goes back to how it was on ${formatDate(copyDate)}, ${formatTime(copyDate)}. What changed since then is kept in a copy, so you can switch back.`
        }
        confirm={{ label: 'Undo', loading: busy === 'undo', onPress: undo }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  wide: { flex: 1 },
  sheet: { gap: space.lg, paddingHorizontal: space.xl, paddingBottom: space.lg },
  lines: { gap: space.xs },
});
