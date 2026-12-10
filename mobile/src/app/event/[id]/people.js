/**
 * People of an event (route: /event/:id/people)
 *
 *   Add people (POST /events/:id/people), rename them (PATCH ...), or remove
 *   them (DELETE ...). The server refuses to remove someone who still has
 *   expenses and says so; that message is shown as is.
 */
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { Avatar, Card, EmptyState, SectionTitle } from '@/components/bits';
import { TextField } from '@/components/text-field';
import { Button } from '@/components/button';
import { CenteredState, FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

export default function People() {
  const { id } = useLocalSearchParams();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { data, error, loading, refresh, setData } = useRequest(`/events/${id}`);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  const { event, summary } = data;
  const totals = Object.fromEntries(summary.byPerson.map((p) => [p.personId, p]));

  /** Add the typed person. */
  const add = async () => {
    if (!name.trim()) return;
    setAdding(true);
    setAddError('');
    try {
      setData(await api.post(`/events/${id}/people`, { name: name.trim() }));
      setName('');
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  };

  /** Save a rename. */
  const saveEdit = async () => {
    if (!editing?.name.trim()) return;
    try {
      setData(await api.patch(`/events/${id}/people/${editing.id}`, { name: editing.name.trim() }));
      setEditing(null);
    } catch (err) {
      Alert.alert('Could not rename', err.message);
    }
  };

  /** Remove after confirming; the server blocks people with expenses. */
  const remove = (person) =>
    Alert.alert(`Remove ${person.name}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            setData(await api.del(`/events/${id}/people/${person.id}`));
          } catch (err) {
            Alert.alert('Cannot remove', err.message);
          }
        },
      },
    ]);

  return (
    <FormScreen>
      <View style={styles.addRow}>
        <TextField
          style={styles.flex}
          value={name}
          onChangeText={(t) => {
            setName(t);
            setAddError('');
          }}
          placeholder="Add a person"
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={add}
          maxLength={60}
          error={addError}
        />
        <Button title="Add" onPress={add} loading={adding} style={styles.addBtn} />
      </View>

      {event.people.length ? (
        <View style={styles.group}>
          <SectionTitle>{event.people.length} {event.people.length === 1 ? 'person' : 'people'}</SectionTitle>
          <Card>
            {event.people.map((p, i) => {
              const isEditing = editing?.id === p.id;
              const stats = totals[p.id];
              return (
                <View
                  key={p.id}
                  style={[styles.row, i < event.people.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
                >
                  <Avatar name={isEditing ? editing.name : p.name} size={36} />
                  {isEditing ? (
                    <TextField
                      style={styles.flex}
                      value={editing.name}
                      onChangeText={(t) => setEditing({ ...editing, name: t })}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={saveEdit}
                      maxLength={60}
                    />
                  ) : (
                    <View style={styles.flex}>
                      <Text style={[styles.name, { color: colors.text }]}>{p.name}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {formatMoney(stats?.total || 0, user?.currency)} · {stats?.count || 0} {stats?.count === 1 ? 'expense' : 'expenses'}
                      </Text>
                    </View>
                  )}
                  {isEditing ? (
                    <>
                      <Pressable hitSlop={8} onPress={saveEdit} accessibilityLabel="Save name">
                        <Ionicons name="checkmark-circle" size={26} color={colors.primary} />
                      </Pressable>
                      <Pressable hitSlop={8} onPress={() => setEditing(null)} accessibilityLabel="Cancel">
                        <Ionicons name="close-circle-outline" size={26} color={colors.textFaint} />
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable hitSlop={8} onPress={() => setEditing({ id: p.id, name: p.name })} accessibilityLabel={`Rename ${p.name}`}>
                        <Ionicons name="pencil-outline" size={20} color={colors.textMuted} />
                      </Pressable>
                      <Pressable
                        hitSlop={8}
                        onPress={() => remove(p)}
                        accessibilityLabel={`Remove ${p.name}`}
                        style={[styles.iconBtn, { backgroundColor: colors.dangerSoft }]}
                      >
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </Pressable>
                    </>
                  )}
                </View>
              );
            })}
          </Card>
        </View>
      ) : (
        <EmptyState icon="people-outline" title="No people yet" message="Add everyone who will spend money on this event." />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  addRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  addBtn: { minWidth: 76 },
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  name: { fontSize: font.body, fontWeight: '600' },
  meta: { fontSize: font.small, marginTop: 2 },
  iconBtn: { width: 30, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
});
