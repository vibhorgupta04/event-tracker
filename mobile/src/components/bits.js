/**
 * Small presentational pieces shared by many screens:
 *
 *   <CategoryIcon category="food_drinks" size={40} />   tinted round icon
 *   <Avatar name="Asha Rao" size={36} />                 initials bubble
 *   <EmptyState icon title message action />            friendly empty list
 *   <Card>                                              rounded surface
 *   <SectionTitle>                                      small caps header
 *   <ListRow icon title subtitle right onPress />       tappable settings-style row (hideChevron for choices)
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { getCategory } from '@/lib/categories';
import { initials } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

/** Round icon tinted with the category colour. */
export function CategoryIcon({ category, size = 40 }) {
  const cat = getCategory(category);
  return (
    <View style={[styles.round, { width: size, height: size, backgroundColor: cat.color + '22' }]}>
      <Ionicons name={cat.icon} size={size * 0.5} color={cat.color} />
    </View>
  );
}

/** Initials in a soft circle. */
export function Avatar({ name, size = 36 }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.round, { width: size, height: size, backgroundColor: colors.primarySoft }]}>
      <Text style={{ color: colors.primary, fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}

/** Centered illustration for an empty list. */
export function EmptyState({ icon = 'sparkles-outline', title, message, action }) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.round, { width: 64, height: 64, backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name={icon} size={28} color={colors.textMuted} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      {message ? <Text style={[styles.emptyMessage, { color: colors.textMuted }]}>{message}</Text> : null}
      {action}
    </View>
  );
}

/** Rounded surface that groups content. */
export function Card({ children, style }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}>{children}</View>;
}

/** Small uppercase label above a group. */
export function SectionTitle({ children, right }) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.section, { color: colors.textMuted }]}>{children}</Text>
      {right}
    </View>
  );
}

/** Settings-style row; shows a chevron when tappable. */
export function ListRow({ icon, iconColor, left, title, subtitle, right, onPress, destructive, last, hideChevron }) {
  const { colors } = useTheme();
  const titleColor = destructive ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      {left ?? (icon ? <Ionicons name={icon} size={20} color={iconColor || (destructive ? colors.danger : colors.textMuted)} /> : null)}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: titleColor }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: colors.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {onPress && !destructive && !hideChevron ? <Ionicons name="chevron-forward" size={18} color={colors.textFaint} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl },
  emptyTitle: { fontSize: font.title, fontWeight: '600' },
  emptyMessage: { fontSize: font.body, textAlign: 'center', lineHeight: 21 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  section: { fontSize: font.caption, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 54 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: font.body, fontWeight: '500' },
  rowSubtitle: { fontSize: font.small },
});
