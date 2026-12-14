/**
 * Bottom tabs: Events (home, route "/"), Friends and Account.
 *
 *   Uses a custom floating pill tab bar (PillTabBar) instead of the default
 *   one, so the icon, name and active highlight are fully under our control
 *   and render the same on every screen size.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Avatar } from '@/components/bits';
import { font, spacing } from '@/theme';

/**
 * Floating pill bar: icon above name, the active tab sits in a rounded pill.
 * @param {import('@react-navigation/bottom-tabs').BottomTabBarProps} props
 */
function PillTabBar({ state, descriptors }) {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View style={[styles.bar, { backgroundColor: dark ? colors.surfaceAlt : colors.surface, borderColor: colors.border }]}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const color = focused ? colors.text : colors.textMuted;

          /** Switch tabs by path; the Events tab is route 'index' at '/'. */
          const onPress = () => {
            if (!focused) router.navigate(route.name === 'index' ? '/' : '/' + route.name);
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.title}
              onPress={onPress}
              style={styles.item}
            >
              <View style={[styles.pill, focused && { backgroundColor: dark ? colors.background : colors.surfaceAlt }]}>
                {options.tabBarIcon?.({ focused, color, size: 22 })}
                <Text style={[styles.label, { color }]} numberOfLines={1}>
                  {options.title}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const { user } = useAuth();

  return (
    <Tabs
      tabBar={(props) => <PillTabBar {...props} />}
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

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 64,
    padding: 6,
    borderRadius: 32,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  item: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' },
  pill: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: spacing.xl,
    height: '100%',
    borderRadius: 26,
  },
  label: { fontSize: font.caption - 1, fontWeight: '500' },
});
