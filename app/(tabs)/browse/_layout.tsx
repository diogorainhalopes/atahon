import { Stack } from 'expo-router';
import { color } from '@theme';

export default function BrowseLayout() {
  return (
    <Stack
      screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: color.ink } }}
    />
  );
}
