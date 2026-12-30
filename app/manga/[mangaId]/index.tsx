import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowsLeftRight,
  BookmarkSimple,
  DownloadSimple,
  Eye,
  EyeSlash,
  Lightning,
  Play,
  SlidersHorizontal,
  Stack,
  Stop,
  type Icon,
} from '@icons';
import { color, radius, size, space } from '@theme';
import {
  Banner,
  Button,
  Cover,
  CoverImage,
  Dialog,
  EmptyState,
  IconButton,
  Press,
  RowsSkeleton,
  Segmented,
  Setting,
  Sheet,
  Tag,
  Text,
  TopBar,
} from '@ui';
import { BucketPickerModal } from '@components/BucketPickerModal';
import { ChapterRow } from '@components/ChapterRow';
import { DETAIL_COVER_WIDTH, useCoverLanding } from '@components/CoverFlight';
import { RemoveFromLibraryDialog } from '@components/RemoveFromLibraryDialog';
import { SelectionActions, SelectionHeader } from '@components/Selection';
import { useDownloadGuard } from '@components/useDownloadGuard';
import type { Chapter, Manga } from '@db/schema';
import { describeTrouble, sourceTrouble } from '@/library/sourceTrouble';
import { useCoverTint } from '@hooks/useCoverTint';
import { useCategoryIdsForManga } from '@queries/categories';
import { useBulkEnqueueDownload, useCancelMangaDownloads, useDeleteDownload } from '@queries/downloads';
import { useInstalledExtensions } from '@queries/extensions';
import {
  useBulkMarkRead,
  useFetchChapterList,
  useFetchMangaDetails,
  useLastReadChapter,
  useLibraryManga,
  useMangaChapters,
  useMangaDetail,
  useToggleLibrary,
  useToggleSmartDownloads,
} from '@queries/manga';
import { useDownloadStore } from '@stores/downloadStore';
import { useSettingsStore } from '@stores/settingsStore';
import { shortChapter } from '@utils/chapterTitle';
import { findTwin } from '@utils/titleMatch';
import { requestNotificationPermission } from '@utils/notificationPermission';

type Show = 'all' | 'unread' | 'downloaded';
type Order = 'newest' | 'oldest';

const SHOW: { label: string; value: Show }[] = [
  { label: 'All', value: 'all' },
  { label: 'Unread', value: 'unread' },
  { label: 'Downloaded', value: 'downloaded' },
];
const ORDER: { label: string; value: Order }[] = [
  { label: 'Newest first', value: 'newest' },
  { label: 'Oldest first', value: 'oldest' },
];

/** The numbers extensions use. */
const STATUS: Record<number, string> = {
  1: 'Ongoing',
  2: 'Completed',
  3: 'Licensed',
  4: 'Finished',
  5: 'Cancelled',
  6: 'On hiatus',
};

function readGenres(json: string | null): string[] {
  try {
    return json ? JSON.parse(json) : [];
  } catch {
    return [];
  }
}

/** What the main button opens. `chapters` is newest first. */
function nextToRead(chapters: Chapter[], lastReadId?: number): Chapter | undefined {
  const last = chapters.findIndex((ch) => ch.id === lastReadId);
  if (last >= 0) return chapters[last].read && last > 0 ? chapters[last - 1] : chapters[last];
  return chapters.findLast((ch) => !ch.read) ?? chapters.at(-1);
}

function Toggle({ icon: Glyph, label, on, tint, onPress }: { icon: Icon; label: string; on: boolean; tint: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} accessibilityLabel={label} accessibilityState={{ selected: on }} style={styles.toggle}>
      <Glyph size={size.icon} color={on ? tint : color.paper} weight={on ? 'fill' : 'regular'} />
      <Text variant="small" tone={on ? 'paper' : 'muted'} numberOfLines={2} maxFontSizeMultiplier={1.3} style={styles.toggleLabel}>
        {label}
      </Text>
    </Press>
  );
}

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable
      onPress={() => setOpen(!open)}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ expanded: open }}
    >
      <Text tone="muted" numberOfLines={open ? undefined : 3}>
        {text}
      </Text>
      <Text variant="label" style={styles.more}>
        {open ? 'Less' : 'More'}
      </Text>
    </Pressable>
  );
}

export default function MangaScreen() {
  const mangaId = Number(useLocalSearchParams<{ mangaId: string }>().mangaId);
  const { data: manga, isLoading } = useMangaDetail(mangaId);

  if (manga) return <MangaDetail manga={manga} />;
  return (
    <View style={styles.screen}>
      <TopBar />
      {isLoading ? <RowsSkeleton /> : <EmptyState title="This manga is gone" message="It is no longer on this device." />}
    </View>
  );
}

function MangaDetail({ manga }: { manga: Manga }) {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const tint = useCoverTint(manga.thumbnailUrl, manga.sourceId);
  const { flying, onCoverReady, flyBack } = useCoverLanding(manga);

  const { data: chapters } = useMangaChapters(manga.id);
  const { data: lastRead } = useLastReadChapter(manga.id);
  const { data: buckets } = useCategoryIdsForManga(manga.id);
  const { data: extensions } = useInstalledExtensions();
  const sources = extensions?.flatMap((ext) => ext.sources);
  const source = sources?.find((s) => s.id === manga.sourceId);
  const trouble = manga.inLibrary ? sourceTrouble(manga, sources && new Set(sources.map((s) => s.id))) : null;
  const { data: library } = useLibraryManga();
  const twin = useMemo(() => findTwin(manga, library ?? []), [manga, library]);

  const fetchDetails = useFetchMangaDetails();
  const fetchChapters = useFetchChapterList();
  const toggleLibrary = useToggleLibrary();
  const toggleSmart = useToggleSmartDownloads();
  const enqueue = useBulkEnqueueDownload();
  const cancelDownloads = useCancelMangaDownloads();
  const deleteDownload = useDeleteDownload();
  const markRead = useBulkMarkRead();
  const { guard, dialogs } = useDownloadGuard();
  const downloading = useDownloadStore((s) =>
    s.queue.some((q) => q.mangaId === manga.id && (q.status === 'queued' || q.status === 'downloading')),
  );

  const [show, setShow] = useState<Show>('all');
  const [order, setOrder] = useState<Order>('newest');
  const [viewOpen, setViewOpen] = useState(false);
  const [bucketsOpen, setBucketsOpen] = useState(false);
  const [removing, setRemoving] = useState<number[] | null>(null);
  const [addingTwin, setAddingTwin] = useState(false);
  const [deleting, setDeleting] = useState<Chapter | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const selecting = selected.size > 0;
  const findElsewhere = () => router.push({ pathname: '/move/[mangaId]', params: { mangaId: manga.id } });

  // ─── Loading from the source ───────────────────────────────────────

  const refreshing = fetchDetails.isPending || fetchChapters.isPending;
  const refresh = () => {
    if (refreshing) return;
    fetchDetails.mutate({ mangaId: manga.id, sourceId: manga.sourceId });
    fetchChapters.mutate(manga);
  };
  const failed = !refreshing && (fetchChapters.isError || fetchDetails.isError);

  const asked = useRef(false);
  useEffect(() => {
    if (manga.initialized || asked.current) return;
    asked.current = true;
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only for the first visit
  }, [manga.initialized]);

  // ─── Leaving ───────────────────────────────────────────────────────

  const offset = useRef(0);
  const scrollY = useSharedValue(0);
  const leave = useRef(flyBack);
  leave.current = flyBack;
  useEffect(() => navigation.addListener('beforeRemove', () => leave.current(offset.current)), [navigation]);

  useEffect(() => {
    if (!selecting) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected(new Set());
      return true;
    });
    return () => back.remove();
  }, [selecting]);

  // ─── Chapters ──────────────────────────────────────────────────────

  const shown = useMemo(() => {
    const kept = (chapters ?? []).filter(
      (ch) => show === 'all' || (show === 'unread' ? !ch.read : ch.downloadStatus === 3),
    );
    return order === 'newest' ? kept : kept.reverse();
  }, [chapters, show, order]);
  const next = useMemo(() => nextToRead(chapters ?? [], lastRead?.id), [chapters, lastRead?.id]);
  const started = !!lastRead || !!chapters?.some((ch) => ch.read);
  const missing = useMemo(() => (chapters ?? []).filter((ch) => ch.downloadStatus === 0), [chapters]);

  const open = useCallback(
    (chapter: Chapter) =>
      router.push({
        pathname: '/manga/[mangaId]/reader/[chapterId]',
        params: { mangaId: manga.id, chapterId: chapter.id },
      }),
    [router, manga.id],
  );
  const select = useCallback(
    (chapter: Chapter) =>
      setSelected((before) => {
        const after = new Set(before);
        if (!after.delete(chapter.id)) after.add(chapter.id);
        return after;
      }),
    [],
  );
  const { mutate: enqueueAll } = enqueue;
  const download = useCallback(
    (wanted: Chapter[]) =>
      guard(wanted.map((ch) => ({ chapterId: ch.id, mangaId: manga.id })), () =>
        enqueueAll(
          wanted.map((ch) => ({
            chapterId: ch.id,
            mangaId: manga.id,
            mangaTitle: manga.title,
            chapterName: ch.name,
            sourceId: manga.sourceId,
            chapterUrl: ch.sourceUrl,
          })),
        ),
      ),
    [guard, enqueueAll, manga.id, manga.title, manga.sourceId],
  );
  const downloadOne = useCallback((chapter: Chapter) => download([chapter]), [download]);

  const mark = (read: boolean) => {
    markRead.mutate({ chapterIds: [...selected], read, mangaId: manga.id });
    setSelected(new Set());
  };
  const changeLibrary = () => {
    if (manga.inLibrary) return setRemoving([manga.id]);
    if (twin) return setAddingTwin(true);
    addToLibrary();
  };
  const addToLibrary = () => {
    toggleLibrary.mutate({ mangaId: manga.id, inLibrary: true });
    // The library is checked in the background, and this is how the user hears of it.
    if (useSettingsStore.getState().libraryUpdateInterval > 0) requestNotificationPermission();
  };

  // ─── Header ────────────────────────────────────────────────────────

  const top = insets.top + size.topBar;
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [90, 170], [0, 1], 'clamp') }));
  const genres = useMemo(() => readGenres(manga.genre), [manga.genre]);
  const people = [...new Set([manga.author, manga.artist].filter(Boolean))].join(', ');
  const facts = [STATUS[manga.status], source?.name].filter(Boolean).join(' · ');

  const header = (
    <View>
      {manga.thumbnailUrl && (
        <View style={[styles.backdrop, { height: top + 260 }]}>
          <CoverImage uri={manga.thumbnailUrl} sourceId={manga.sourceId} blurRadius={30} />
          <LinearGradient colors={[color.scrim, color.ink]} style={StyleSheet.absoluteFill} />
        </View>
      )}
      <View style={[styles.intro, { paddingTop: top + space.sm }]}>
        <View style={flying && styles.hidden}>
          <Cover uri={manga.thumbnailUrl} sourceId={manga.sourceId} title={manga.title} width={DETAIL_COVER_WIDTH} onLoad={onCoverReady} />
        </View>
        <View style={styles.names}>
          <Text variant="title" selectable accessibilityRole="header" numberOfLines={5}>
            {manga.title}
          </Text>
          {!!people && (
            <Text variant="caption" numberOfLines={2}>
              {people}
            </Text>
          )}
          {!!facts && (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {facts}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.body}>
        {next && (
          <Button
            icon={Play}
            tint={tint}
            label={`${started ? 'Continue' : 'Start'} ${shortChapter(next.name, next.chapterNumber)}`}
            onPress={() => open(next)}
          />
        )}
        <View style={styles.toggles}>
          <Toggle icon={BookmarkSimple} label={manga.inLibrary ? 'In library' : 'Add'} on={manga.inLibrary} tint={tint} onPress={changeLibrary} />
          <Toggle icon={Stack} label="Buckets" on={!!buckets?.length} tint={tint} onPress={() => setBucketsOpen(true)} />
          <Toggle
            icon={Lightning}
            label="Smart download"
            on={manga.smartDownloads}
            tint={tint}
            onPress={() => toggleSmart.mutate({ mangaId: manga.id, enabled: !manga.smartDownloads })}
          />
        </View>
        {!!manga.description && <Description text={manga.description} />}
      </View>
      {genres.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.genres}>
          {genres.map((genre) => (
            <Tag key={genre} label={genre} />
          ))}
        </ScrollView>
      )}

      <View style={styles.listHeader}>
        <Text variant="heading" accessibilityRole="header" style={styles.fill}>
          {show === 'all' ? `${shown.length} chapters` : `${shown.length} of ${chapters?.length ?? 0} chapters`}
        </Text>
        {downloading ? (
          <IconButton
            icon={Stop}
            weight="fill"
            label="Stop downloads"
            busy={cancelDownloads.isPending}
            onPress={() => cancelDownloads.mutate({ mangaId: manga.id })}
          />
        ) : (
          missing.length > 0 && (
            <IconButton icon={DownloadSimple} label="Download all chapters" busy={enqueue.isPending} onPress={() => download(missing)} />
          )
        )}
        <IconButton icon={SlidersHorizontal} label="View" dot={show !== 'all'} onPress={() => setViewOpen(true)} />
      </View>
      {trouble && (
        <Banner message={describeTrouble(trouble)}>
          <Button label="Find elsewhere" kind="plain" compact onPress={findElsewhere} />
        </Banner>
      )}
      {failed && !trouble && (
        <Banner message="Could not reach the source. The list may be out of date.">
          <Button label="Retry" kind="plain" compact onPress={refresh} />
        </Banner>
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlashList
        data={shown}
        extraData={[selected, tint]}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <ChapterRow
            chapter={item}
            tint={tint}
            selecting={selecting}
            selected={selected.has(item.id)}
            onOpen={open}
            onSelect={select}
            onDownload={downloadOne}
            onDelete={setDeleting}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          !chapters || refreshing ? (
            <RowsSkeleton />
          ) : (
            <Text tone="muted" style={styles.none}>
              {show === 'all' ? 'The source has no chapters.' : `No ${show} chapters.`}
            </Text>
          )
        }
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
          scrollY.value = offset.current;
        }}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing && !!chapters?.length}
            onRefresh={refresh}
            progressViewOffset={top}
            colors={[color.onPaper]}
            progressBackgroundColor={color.paper}
          />
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + (selecting ? size.tabBar : 0) + space.xl }}
      />

      <View style={styles.bar}>
        {selecting ? (
          <SelectionHeader
            count={selected.size}
            onClose={() => setSelected(new Set())}
            onSelectAll={() => setSelected(new Set(shown.map((ch) => ch.id)))}
          />
        ) : (
          <>
            <Animated.View style={[styles.barTitle, { paddingTop: insets.top, height: top }, barStyle]} pointerEvents="none">
              <Text variant="heading" numberOfLines={1}>
                {manga.title}
              </Text>
            </Animated.View>
            <TopBar clear>
              {manga.inLibrary && <IconButton icon={ArrowsLeftRight} label="Move to another source" floating onPress={findElsewhere} />}
            </TopBar>
          </>
        )}
      </View>
      <SelectionActions
        visible={selecting}
        actions={[
          { icon: Eye, label: 'Mark read', onPress: () => mark(true) },
          { icon: EyeSlash, label: 'Mark unread', onPress: () => mark(false) },
          {
            icon: DownloadSimple,
            label: 'Download',
            onPress: () => {
              download(missing.filter((ch) => selected.has(ch.id)));
              setSelected(new Set());
            },
          },
        ]}
      />

      <Sheet visible={viewOpen} onClose={() => setViewOpen(false)} title="View" seeThrough>
        <View style={styles.sheet}>
          <Setting label="Show" flush>
            <Segmented label="Show" options={SHOW} value={show} onChange={setShow} />
          </Setting>
          <Setting label="Order" flush>
            <Segmented label="Order" options={ORDER} value={order} onChange={setOrder} />
          </Setting>
        </View>
      </Sheet>
      <Dialog
        visible={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete download?"
        message={deleting ? `${shortChapter(deleting.name, deleting.chapterNumber)} is removed from this device. You can download it again.` : undefined}
        confirm={{
          label: 'Delete',
          kind: 'danger',
          loading: deleteDownload.isPending,
          onPress: () =>
            deleting &&
            deleteDownload.mutate({ chapterId: deleting.id, mangaId: manga.id }, { onSettled: () => setDeleting(null) }),
        }}
      />
      <Dialog
        visible={addingTwin}
        onClose={() => setAddingTwin(false)}
        title="Already in your library"
        message={`You have this manga from ${sources?.find((s) => s.id === twin?.sourceId)?.name ?? 'another source'}. Adding it again keeps separate progress for each.`}
        confirm={{
          label: 'Add anyway',
          onPress: () => {
            setAddingTwin(false);
            addToLibrary();
          },
        }}
      />
      {dialogs}
      <RemoveFromLibraryDialog mangaIds={removing} onClose={() => setRemoving(null)} />
      <BucketPickerModal visible={bucketsOpen} onClose={() => setBucketsOpen(false)} mangaIds={[manga.id]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  fill: { flex: 1 },
  hidden: { opacity: 0 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0 },
  intro: { flexDirection: 'row', alignItems: 'flex-end', gap: space.lg, paddingHorizontal: space.lg },
  names: { flex: 1, gap: 6 },
  body: { gap: space.lg, padding: space.lg },
  toggles: { flexDirection: 'row', gap: space.sm },
  toggle: {
    flex: 1,
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: space.xs,
    borderRadius: radius.surface,
    borderCurve: 'continuous',
    backgroundColor: color.surface,
  },
  toggleLabel: { textAlign: 'center' },
  more: { paddingTop: space.xs },
  genres: { gap: space.sm, paddingHorizontal: space.lg },
  listHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg, paddingRight: space.xs, paddingTop: space.lg },
  none: { padding: space.lg },
  bar: { position: 'absolute', top: 0, left: 0, right: 0 },
  barTitle: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    justifyContent: 'center',
    paddingHorizontal: 60,
    backgroundColor: color.ink,
  },
  sheet: { paddingHorizontal: space.xl },
});
