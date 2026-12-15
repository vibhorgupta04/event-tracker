/**
 * Bottom tabs: Events (home, route "/"), Friends and Account.
 *
 *   Uses the shared BottomNav component (see components/bottom-nav.js) so the
 *   same pill bar renders on the top-level tabs and on nested screens that
 *   want it visible (e.g. the event detail screen).
 */
import { router } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Avatar } from '@/components/bits';
import { BottomNav } from '@/components/bottom-nav';

/**
 * Adapt React Navigation's tab-bar props to BottomNav's `items` shape. We
 * navigate with the expo-router `router` instead of the `navigation` prop
 * because expo-router 58's `tabBar` callback does not pass it reliably.
 * @param {import('@react-navigation/bottom-tabs').BottomTabBarProps} props
 */
function TabsBottomNav({ state, descriptors }) {
  const items = state.routes.map((route, index) => {
    const focused = state.index === index;
    const { options } = descriptors[route.key];
    return {
      key: route.key,
      title: options.title || route.name,
      focused,
      icon: ({ color, size }) => options.tabBarIcon?.({ focused, color, size }),
      onPress: () => {
        if (!focused) router.navigate(route.name === 'index' ? '/' : '/' + route.name);
      },
    };
  });
  return <BottomNav items={items} />;
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const { user } = useAuth();

  return (
    <Tabs
      tabBar={(props) => <TabsBottomNav {...props} />}
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Events',
          tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: 'Friends',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'people' : 'people-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ size }) => <Avatar name={user?.name} size={size} />,
        }}
      />
    </Tabs>
  );
}
