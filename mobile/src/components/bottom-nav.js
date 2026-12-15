/**
 * BottomNav:
 *
 *   The app's pill-shaped bottom navigation. On the three top-level tab
 *   screens it is wired to the React Navigation tab bar (see (tabs)/_layout);
 *   on nested screens that still want it visible (e.g. the event detail)
 *   render it directly with `<BottomNav active="events" />`. Icon above name,
 *   the active tab sits in a rounded pill.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Avatar } from '@/components/bits';
import { font, spacing } from '@/theme';

/** The three top-level destinations, in order. */
const TABS = [
  { key: 'events', title: 'Events', path: '/', icon: ({ color, size }) => <Ionicons name="calendar-outline" size={size} color={color} /> },
  {
    key: 'friends',
    title: 'Friends',
    path: '/friends',
    icon: ({ focused, color, size }) => <Ionicons name={focused ? 'people' : 'people-outline'} size={size} color={color} />,
  },
  { key: 'account', title: 'Account', path: '/account', renderIcon: ({ size, user }) => <Avatar name={user?.name} size={size} /> },
];

/**
 * Pill bar at the bottom of the screen.
 * @param {{ active?: 'events'|'friends'|'account', items?: Array<{ key: string, title: string, icon: Function, focused: boolean, onPress: Function }> }} props
 *   `items` is the React Navigation-driven form used by the tabs layout; when
 *   omitted the component uses its own hardcoded tabs and `router.navigate`.
 */
export function BottomNav({ active = 'events', items }) {
  const { colors, scheme } = useTheme();
  const { user } = useAuth();
  const dark = scheme === 'dark';

  const resolved =
    items ||
    TABS.map((t) => ({
      key: t.key,
      title: t.title,
      focused: t.key === active,
      icon: ({ focused, color, size }) =>
        t.renderIcon ? t.renderIcon({ size, user }) : t.icon({ focused, color, size }),
      onPress: () => {
        if (t.key !== active) router.navigate(t.path);
      },
    }));

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View style={[styles.bar, { backgroundColor: dark ? colors.surfaceAlt : colors.surface, borderColor: colors.border }]}>
        {resolved.map((item) => {
          const color = item.focused ? colors.text : colors.textMuted;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: item.focused }}
              accessibilityLabel={item.title}
              onPress={item.onPress}
              style={styles.item}
            >
              <View style={[styles.pill, item.focused && { backgroundColor: dark ? colors.background : colors.surfaceAlt }]}>
                {item.icon({ focused: item.focused, color, size: 22 })}
                <Text style={[styles.label, { color }]} numberOfLines={1}>
                  {item.title}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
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

/** Heights the bar reserves above the viewport edge, for layout padding. */
export const BOTTOM_NAV_HEIGHT = 64 + spacing.lg; // bar + bottom padding
