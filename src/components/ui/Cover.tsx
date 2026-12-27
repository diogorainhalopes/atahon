import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { color, COVER_RATIO, radius } from '@theme';
import { Text } from './Text';

export interface CoverProps {
  uri: string | null | undefined;
  title: string;
  width: number;
  onLoad?: () => void;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** A manga cover, or its title when there is none. */
export const Cover = memo(function Cover({ uri, title, width, onLoad, children, style }: CoverProps) {
  return (
    <View style={[styles.cover, { width, height: width * COVER_RATIO }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          recyclingKey={uri}
          contentFit="cover"
          transition={120}
          onLoad={onLoad}
          style={StyleSheet.absoluteFill}
          accessible={false}
        />
      ) : (
        <Text
          variant={width > 80 ? 'strong' : 'small'}
          tone="faint"
          numberOfLines={4}
          maxFontSizeMultiplier={1}
          style={[styles.placeholder, width <= 80 && styles.placeholderSmall]}
          importantForAccessibility="no"
        >
          {width > 80 ? title : title.charAt(0).toUpperCase()}
        </Text>
      )}
      <View style={styles.edge} />
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  cover: { borderRadius: radius.cover, overflow: 'hidden', backgroundColor: color.raised },
  // Starts below the tag that a library cover can have in this corner.
  placeholder: { padding: 10, paddingTop: 30 },
  placeholderSmall: { padding: 6 },
  edge: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.cover,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.edge,
  },
});
