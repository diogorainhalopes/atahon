import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Check, CheckCircle, CircleIcon, Clock, DownloadSimple, WarningCircle } from '@icons';
import { color, size, space } from '@theme';
import { IconButton, ListRow, ProgressRing, Text } from '@ui';
import type { Chapter } from '@db/schema';
import { useDownloadStore } from '@stores/downloadStore';
import { chapterTitle } from '@utils/chapterTitle';
import { formatDate } from '@utils/format';

const DOWNLOADED = 3;
const FAILED = 4;

function DownloadButton({ chapter, tint, onDownload, onDelete }: Pick<ChapterRowProps, 'chapter' | 'tint' | 'onDownload' | 'onDelete'>) {
  const status = useDownloadStore((s) => s.queue.find((q) => q.chapterId === chapter.id)?.status);
  const progress = useDownloadStore((s) => s.queue.find((q) => q.chapterId === chapter.id)?.progress ?? 0);

  if (status === 'downloading') {
    return (
      <View style={styles.state} accessible accessibilityLabel={`Downloading, ${Math.round(progress * 100)}%`}>
        <ProgressRing value={progress} tint={tint} />
      </View>
    );
  }
  if (status === 'queued') {
    return (
      <View style={styles.state} accessible accessibilityLabel="Waiting to download">
        <Clock size={22} color={color.faint} />
      </View>
    );
  }
  if (chapter.downloadStatus === DOWNLOADED) {
    return <IconButton icon={CheckCircle} weight="fill" tint={tint} label="Downloaded. Delete" onPress={() => onDelete(chapter)} />;
  }
  if (chapter.downloadStatus === FAILED) {
    return <IconButton icon={WarningCircle} tint={color.danger} label="Download failed. Try again" onPress={() => onDownload(chapter)} />;
  }
  return <IconButton icon={DownloadSimple} tint={color.faint} label="Download" onPress={() => onDownload(chapter)} />;
}

interface ChapterRowProps {
  chapter: Chapter;
  tint: string;
  selecting: boolean;
  selected: boolean;
  onOpen: (chapter: Chapter) => void;
  onSelect: (chapter: Chapter) => void;
  onDownload: (chapter: Chapter) => void;
  onDelete: (chapter: Chapter) => void;
}

export const ChapterRow = memo(function ChapterRow(props: ChapterRowProps) {
  const { chapter, selecting, selected, onOpen, onSelect } = props;
  const { number, title } = chapterTitle(chapter.name, chapter.chapterNumber);
  const date = chapter.uploadDate ? formatDate(chapter.uploadDate) : null;
  const page = !chapter.read && chapter.lastPageRead > 0 ? `Page ${chapter.lastPageRead + 1}` : null;
  // Many chapters have a number and no name. The date is then the most useful thing to say.
  const main = title ?? date ?? `Chapter ${number}`;
  // Some sources send "Unknown" instead of leaving the group out.
  const group = chapter.scanlator?.toLowerCase() === 'unknown' ? null : chapter.scanlator;
  const details = [page, main !== date && date, group].filter(Boolean).join(' · ');

  return (
    <ListRow
      leading={
        number !== null && (
          <Text variant="numeral" tone={chapter.read ? 'faint' : 'paper'} numberOfLines={1} adjustsFontSizeToFit style={styles.number}>
            {number}
          </Text>
        )
      }
      title={main}
      subtitle={details}
      dimmed={chapter.read}
      selected={selected}
      accessibilityLabel={[`Chapter ${number ?? ''}`, title, chapter.read ? 'read' : 'unread', details].filter(Boolean).join(', ')}
      onPress={() => (selecting ? onSelect(chapter) : onOpen(chapter))}
      onLongPress={() => onSelect(chapter)}
      trailing={
        selecting ? (
          <View style={styles.state}>
            {selected ? <Check size={22} color={color.accent} weight="bold" /> : <CircleIcon size={22} color={color.faint} />}
          </View>
        ) : (
          <DownloadButton {...props} />
        )
      }
      style={styles.row}
    />
  );
});

const styles = StyleSheet.create({
  row: { paddingRight: space.xs },
  // Fits "1164.5".
  number: { width: 64 },
  state: { width: size.touch, height: size.touch, alignItems: 'center', justifyContent: 'center' },
});
