/**
 * Appearance (route: /appearance)
 *
 *   System / Light / Dark. The choice applies instantly and is remembered on
 *   this device (context/theme.js).
 */
import { ScrollView, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { Card, ListRow } from '@/components/bits';
import { font, spacing } from '@/theme';

const OPTIONS = [
  { key: 'system', title: 'System', subtitle: 'Match your phone setting', icon: 'phone-portrait-outline' },
  { key: 'light', title: 'Light', icon: 'sunny-outline' },
  { key: 'dark', title: 'Dark', icon: 'moon-outline' },
];

export default function Appearance() {
  const { colors, preference, setPreference } = useTheme();

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Card>
        {OPTIONS.map((o, i) => (
          <ListRow
            key={o.key}
            icon={o.icon}
            title={o.title}
            subtitle={o.subtitle}
            last={i === OPTIONS.length - 1}
            right={preference === o.key ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : null}
            onPress={() => setPreference(o.key)}
            hideChevron
          />
        ))}
      </Card>
      <Text style={[styles.hint, { color: colors.textFaint }]}>Saved on this device.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  hint: { fontSize: font.small, paddingHorizontal: spacing.xs },
});
