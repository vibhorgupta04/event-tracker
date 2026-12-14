/**
 * Account (route: /account)
 *
 *   Profile summary, then settings rows: Profile, Appearance, and the
 *   destructive actions (sign out, delete account) at the bottom.
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Avatar, Card, ListRow, SectionTitle } from '@/components/bits';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { font, spacing } from '@/theme';

const APPEARANCE_LABEL = { system: 'System', light: 'Light', dark: 'Dark' };

export default function Account() {
  const { colors, preference } = useTheme();
  const { user, signOut } = useAuth();

  const confirmSignOut = () =>
    alert('Sign out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);

  /** Delete the account after an explicit confirmation (DELETE /me). */
  const confirmDelete = () =>
    alert(
      'Delete account?',
      'This permanently deletes your account, all events, expenses and bills. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.del('/me');
              await signOut();
            } catch (err) {
              alert('Could not delete account', err.message);
            }
          },
        },
      ]
    );

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Card style={styles.profile}>
        <Avatar name={user?.name || user?.email || user?.phone} size={64} />
        <View style={styles.profileText}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {user?.name || 'Add your name'}
          </Text>
          <Text style={[styles.contact, { color: colors.textMuted }]} numberOfLines={1}>
            {user?.email || user?.phone}
          </Text>
        </View>
      </Card>

      <View style={styles.group}>
        <SectionTitle>Settings</SectionTitle>
        <Card>
          <ListRow icon="person-outline" title="Profile" subtitle="Name, email, mobile, currency" onPress={() => router.push('/profile')} />
          <ListRow icon="people-outline" title="Friends" subtitle="Requests, friends, blocked" onPress={() => router.push('/friends')} />
          <ListRow
            icon="contrast-outline"
            title="Appearance"
            right={<Text style={{ color: colors.textMuted, fontSize: font.body }}>{APPEARANCE_LABEL[preference]}</Text>}
            onPress={() => router.push('/appearance')}
            last
          />
        </Card>
      </View>

      <View style={styles.group}>
        <Card>
          <ListRow icon="log-out-outline" title="Sign out" onPress={confirmSignOut} destructive />
          <ListRow icon="trash-outline" title="Delete account" onPress={confirmDelete} destructive last />
        </Card>
      </View>

      <Text style={[styles.version, { color: colors.textFaint }]}>Version {Constants.expoConfig?.version || '1.0.0'}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.xl, paddingBottom: 110 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.lg },
  profileText: { flex: 1, gap: 4 },
  name: { fontSize: font.title + 1, fontWeight: '700' },
  contact: { fontSize: font.body },
  group: { gap: spacing.sm },
  version: { fontSize: font.caption, textAlign: 'center' },
});
