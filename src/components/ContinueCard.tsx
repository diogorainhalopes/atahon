import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Play } from 'phosphor-react-native';
import { color, radius, space } from '@theme';
import { Cover, Press, Text } from '@ui';
import { useCoverTint } from '@hooks/useCoverTint';
import { useContinueReading } from '@queries/manga';
import { shortChapter } from '@utils/chapterTitle';

/** The next chapter of what was read last, one tap away. */
export function ContinueCard() {
  const router = useRouter();
  const { data: next } = useContinueReading();
  const tint = useCoverTint(next?.thumbnailUrl);
  if (!next) return null;

  const chapter = shortChapter(next.chapterName, next.chapterNumber);
  const place = next.page > 0 ? `${chapter}, page ${next.page + 1}` : chapter;
  return (
    <Press
      sink={0.98}
      onPress={() =>
        router.push({
          pathname: '/manga/[mangaId]/reader/[chapterId]',
          params: { mangaId: next.mangaId, chapterId: next.chapterId },
        })
      }
      accessibilityLabel={`Continue ${next.mangaTitle}, ${place}`}
      style={styles.card}
    >
      {next.thumbnailUrl && (
        <Image source={{ uri: next.thumbnailUrl }} contentFit="cover" blurRadius={24} style={StyleSheet.absoluteFill} accessible={false} />
      )}
      <LinearGradient colors={[color.overlay, color.scrim]} style={StyleSheet.absoluteFill} />
      <Cover uri={next.thumbnailUrl} title={next.mangaTitle} width={72} />
      <View style={styles.text}>
        <Text variant="heading" numberOfLines={2}>
          {next.mangaTitle}
        </Text>
        <Text variant="caption">{place}</Text>
      </View>
      <View style={[styles.play, { backgroundColor: tint }]}>
        <Play size={22} color={color.onPaper} weight="fill" />
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    marginHorizontal: space.gutter / 2,
    marginBottom: space.lg,
    padding: space.md,
    paddingRight: space.lg,
    borderRadius: radius.surface,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: color.raised,
  },
  text: { flex: 1, gap: space.xs },
  play: { width: 48, height: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
});
