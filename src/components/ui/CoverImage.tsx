import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import { useCoverSource } from '@hooks/useCoverSource';

interface CoverImageProps {
  uri: string;
  /** The source the manga is from. */
  sourceId: string;
  blurRadius?: number;
  transition?: number;
  onLoad?: () => void;
}

/** The picture of a cover, filling its parent. */
export function CoverImage({ uri, sourceId, blurRadius, transition, onLoad }: CoverImageProps) {
  const latest = useCoverSource(uri, sourceId);
  // A saved cover can show before the headers are known. Keeping its source stops it from loading twice.
  const [shown, setShown] = useState<{ uri: string; source: ImageSource } | null>(null);
  const source = shown?.uri === uri ? shown.source : latest;

  return (
    <Image
      source={source}
      recyclingKey={uri}
      contentFit="cover"
      blurRadius={blurRadius}
      transition={transition}
      onLoad={() => {
        if (source && !source.headers) setShown({ uri, source });
        onLoad?.();
      }}
      style={StyleSheet.absoluteFill}
      accessible={false}
    />
  );
}
