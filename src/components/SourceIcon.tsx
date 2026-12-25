import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { color } from '@theme';
import { Text } from '@ui';

/** An extension's logo, or the first letter of its name. */
export function SourceIcon({ name, uri, size = 44 }: { name: string; uri?: string; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const box = { width: size, height: size, borderRadius: size / 4 };
  if (uri && failed !== uri) {
    return (
      <Image source={{ uri }} recyclingKey={uri} contentFit="contain" style={box} onError={() => setFailed(uri)} accessible={false} />
    );
  }
  return (
    <View style={[styles.letter, box]} importantForAccessibility="no-hide-descendants">
      <Text variant="heading" maxFontSizeMultiplier={1}>
        {name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  letter: { alignItems: 'center', justifyContent: 'center', backgroundColor: color.raised },
});
