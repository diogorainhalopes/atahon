import { Tabs } from 'expo-router';
import { TabBar } from '@components/TabBar';
import { color } from '@theme';

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: color.ink } }}
    >
      <Tabs.Screen name="library/index" />
      <Tabs.Screen name="browse" />
      <Tabs.Screen name="updates/index" />
      <Tabs.Screen name="history/index" />
      <Tabs.Screen name="more/index" />
    </Tabs>
  );
}
