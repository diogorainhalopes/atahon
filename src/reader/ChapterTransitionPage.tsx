import { StyleSheet, View } from 'react-native';
import { color, space } from '@theme';
import { Button, Text } from '@ui';
import type { Chapter } from '@db/schema';

interface ChapterTransitionPageProps {
  direction: 'prev' | 'next';
  currentChapterName: string;
  targetChapter: Chapter | null;
  onNavigate: () => void;
}

/** The page before the first one and after the last one. */
export function ChapterTransitionPage({ direction, currentChapterName, targetChapter, onNavigate }: ChapterTransitionPageProps) {
  const isNext = direction === 'next';
  return (
    <View style={styles.container}>
      <Text tone="muted" numberOfLines={2}>
        {isNext ? 'You finished' : 'You are at the start of'} {currentChapterName}
      </Text>
      {targetChapter ? (
        <>
          <Text variant="display" numberOfLines={4}>
            {targetChapter.name}
          </Text>
          <Button label={isNext ? 'Next chapter' : 'Previous chapter'} onPress={onNavigate} style={styles.button} />
        </>
      ) : (
        <Text variant="display">{isNext ? 'That was the newest chapter' : 'This is the first chapter'}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', gap: space.lg, padding: space.xl, backgroundColor: color.ink },
  button: { alignSelf: 'flex-start' },
});
