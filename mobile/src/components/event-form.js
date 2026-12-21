/**
 * EventForm:
 *
 *   Name, date and description of an event. When creating (`withPeople`),
 *   it also collects the first people by name; more can be added later from
 *   the event's People screen.
 *
 *   <EventForm initial withPeople onSubmit submitLabel footerExtra />
 *
 *   `onSubmit({ name, date, description, people? })` returns a promise; a
 *   rejection's message is shown under the form. The form saves from a tick
 *   button in the screen header; `submitLabel` is its accessibility label.
 */
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useHeaderSave } from '@/components/header-buttons';
import { TextField } from '@/components/text-field';
import { FormScreen } from '@/components/screen';
import { DateField } from '@/components/pickers';
import { Avatar } from '@/components/bits';
import { font, radius, spacing } from '@/theme';

export function EventForm({ initial, withPeople = false, onSubmit, submitLabel = 'Save', children }) {
  const { colors } = useTheme();
  const [name, setName] = useState(initial?.name || '');
  const [date, setDate] = useState(initial?.date ? new Date(initial.date) : new Date());
  const [description, setDescription] = useState(initial?.description || '');
  const [people, setPeople] = useState([]);
  const [personName, setPersonName] = useState('');
  const [nameError, setNameError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const personInput = useRef(null);

  /** Add the typed name to the list, ignoring blanks and duplicates. */
  const addPerson = () => {
    const n = personName.trim();
    if (!n) return;
    if (!people.some((p) => p.toLowerCase() === n.toLowerCase())) setPeople((list) => [...list, n]);
    setPersonName('');
    personInput.current?.focus();
  };

  const submit = async () => {
    setFormError('');
    if (!name.trim()) {
      setNameError('Give the event a name');
      return;
    }
    setSaving(true);
    try {
      // Include a name still sitting in the input so it is not silently lost.
      const pending = personName.trim();
      const known = people.some((p) => p.toLowerCase() === pending.toLowerCase());
      const allPeople = pending && !known ? [...people, pending] : people;
      await onSubmit({
        name: name.trim(),
        date: date.toISOString(),
        description: description.trim(),
        ...(withPeople ? { people: allPeople } : {}),
      });
    } catch (err) {
      setFormError(err.message);
      setSaving(false);
    }
  };

  // Saves from the tick in the header; submitLabel names it for screen readers.
  useHeaderSave({ onPress: submit, label: submitLabel, loading: saving });

  return (
    <FormScreen>
      <TextField
        label="Event name"
        value={name}
        onChangeText={(t) => {
          setName(t);
          setNameError('');
        }}
        placeholder="e.g. Riya's wedding, Goa trip"
        maxLength={80}
        autoFocus={!initial}
        error={nameError}
      />
      <DateField label="Date" value={date} onChange={setDate} />
      <TextField
        label="Description (optional)"
        value={description}
        onChangeText={setDescription}
        placeholder="What is this event about?"
        multiline
        maxLength={500}
      />

      {withPeople ? (
        <View style={styles.people}>
          <Text style={[styles.label, { color: colors.textMuted }]}>People</Text>
          <View style={styles.addRow}>
            <TextField
              ref={personInput}
              style={styles.flex}
              value={personName}
              onChangeText={setPersonName}
              placeholder="Add a name"
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={addPerson}
              maxLength={60}
            />
            <Pressable
              onPress={addPerson}
              accessibilityLabel="Add person"
              style={[styles.addBtn, { backgroundColor: colors.primary }]}
            >
              <Ionicons name="add" size={24} color={colors.primaryText} />
            </Pressable>
          </View>
          {people.map((p) => (
            <View key={p} style={[styles.personRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Avatar name={p} size={30} />
              <Text style={[styles.personName, { color: colors.text }]}>{p}</Text>
              <Pressable hitSlop={10} onPress={() => setPeople((list) => list.filter((x) => x !== p))} accessibilityLabel={`Remove ${p}`}>
                <Ionicons name="close-circle" size={20} color={colors.textFaint} />
              </Pressable>
            </View>
          ))}
          {!people.length ? (
            <Text style={[styles.hint, { color: colors.textFaint }]}>Add everyone who will spend money on this event.</Text>
          ) : null}
        </View>
      ) : null}

      {children}
      {formError ? <Text style={[styles.formError, { color: colors.danger }]}>{formError}</Text> : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  people: { gap: spacing.sm },
  label: { fontSize: font.small, fontWeight: '500' },
  addRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  addBtn: { width: 50, height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    paddingRight: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  personName: { flex: 1, fontSize: font.body },
  hint: { fontSize: font.small },
  formError: { fontSize: font.small, textAlign: 'center' },
});
