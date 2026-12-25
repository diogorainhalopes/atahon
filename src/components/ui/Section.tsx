import { StyleSheet, View } from 'react-native';
import { color, radius, space } from '@theme';
import { Text } from './Text';

/** A titled group of rows. Groups are separated by space, not by boxes. */
export function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <SectionTitle title={title} />
      {children}
      {!!note && (
        <Text variant="caption" tone="faint" style={styles.note}>
          {note}
        </Text>
      )}
    </View>
  );
}

export function SectionTitle({ title, count }: { title: string; count?: number }) {
  return (
    <View style={styles.title}>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {count !== undefined && (
        <Text variant="caption" tone="faint" style={styles.count}>
          {count}
        </Text>
      )}
    </View>
  );
}

/** A label above a control that needs the full width. */
export function Setting({ label, children, flush = false }: { label: string; children: React.ReactNode; flush?: boolean }) {
  return (
    <View style={[styles.setting, flush && styles.flush]}>
      <Text variant="strong">{label}</Text>
      {children}
    </View>
  );
}

/** Something about this screen the reader should know, with at most one way to act on it. */
export function Banner({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Text variant="caption" style={styles.bannerText}>
        {message}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingTop: space.xl },
  title: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xs,
  },
  count: { fontVariant: ['tabular-nums'] },
  note: { paddingHorizontal: space.lg, paddingTop: space.sm },
  setting: { gap: 10, paddingHorizontal: space.lg, paddingVertical: space.md },
  flush: { paddingHorizontal: 0 },
  banner: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.lg,
    marginVertical: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.surface,
    backgroundColor: color.raised,
  },
  bannerText: { flex: 1, paddingVertical: space.sm },
});
