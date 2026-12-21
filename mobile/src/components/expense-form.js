/**
 * ExpenseForm:
 *
 *   The add / edit form for one expense. Used by expense/new and
 *   expense/[id]/edit. Laid out top to bottom:
 *
 *     hero card   the category's icon, a large centred amount and the title
 *     Category    pill chips
 *     Details     settings-style rows: Paid by (opens a sheet), Date
 *     Notes       a borderless multi-line field in a card
 *     Bill        attach, preview, replace or remove a photo
 *
 *   <ExpenseForm people currency initial onSubmit submitLabel />
 *
 *   `onSubmit(formData)` gets a ready-to-send FormData (multipart, because a
 *   bill file may be attached) and returns a promise; the form shows the
 *   server's error message if it rejects. The form saves from a tick button
 *   in the screen header; `submitLabel` is its accessibility label.
 */
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useHeaderSave } from '@/components/header-buttons';
import { FormScreen } from '@/components/screen';
import { Avatar, Card, CategoryIcon, SectionTitle } from '@/components/bits';
import { CategoryPicker, InlineDate, PersonSheet } from '@/components/pickers';
import { BillPicker } from '@/components/bill';
import { DEFAULT_CATEGORY } from '@/lib/categories';
import { font, radius, spacing } from '@/theme';

/** Currency symbol for the amount field, e.g. "INR" -> "₹". */
function currencySymbol(currency) {
  try {
    return (
      new Intl.NumberFormat(undefined, { style: 'currency', currency })
        .formatToParts(0)
        .find((p) => p.type === 'currency')?.value || currency
    );
  } catch {
    return currency;
  }
}

/**
 * Turn form state into multipart data. On edit, the bill is only sent when
 * it changed: a new local photo is uploaded, a removed one sends removeBill.
 */
function toFormData(values, initialBill) {
  const fd = new FormData();
  fd.append('title', values.title.trim());
  fd.append('amount', String(values.amount).replace(',', '.'));
  fd.append('category', values.category);
  fd.append('paidBy', values.paidBy);
  fd.append('date', values.date.toISOString());
  fd.append('notes', values.notes.trim());

  if (values.bill?.local) {
    // On web the picker gives us a real File; on native, the { uri, name, type }
    // shape React Native's FormData expects.
    if (values.bill.file) fd.append('bill', values.bill.file, values.bill.name);
    else fd.append('bill', { uri: values.bill.uri, name: values.bill.name, type: values.bill.mimeType });
  } else if (!values.bill && initialBill) {
    fd.append('removeBill', 'true');
  }
  return fd;
}


// Remove the browser's default focus outline on web; these inputs sit
// borderless inside cards, so the card itself frames them.
const webReset = Platform.OS === 'web' ? { outlineStyle: 'none' } : null;

/**
 * One settings-style row inside the Details card: tinted icon, label on the
 * left, the value (children) on the right; a chevron when the row is tappable.
 * @param {{ icon: string, label: string, onPress?: () => void, children: React.ReactNode, last?: boolean, a11y?: string }} props
 */
function DetailRow({ icon, label, onPress, children, last, a11y }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={a11y}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={16} color={colors.primary} />
      </View>
      <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.rowValue}>{children}</View>
      {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textFaint} /> : null}
    </Pressable>
  );
}

export function ExpenseForm({ people, currency = 'INR', initial, onSubmit, submitLabel = 'Save expense' }) {
  const { colors } = useTheme();
  const [values, setValues] = useState(() => ({
    title: initial?.title || '',
    amount: initial ? String(initial.amount) : '',
    category: initial?.category || DEFAULT_CATEGORY,
    // New expenses default to "you" (the person tied to the current account);
    // fall back to the only person, else leave it for the user to choose.
    paidBy: initial?.paidBy || people.find((p) => p.you)?.id || (people.length === 1 ? people[0].id : null),
    date: initial?.date ? new Date(initial.date) : new Date(),
    notes: initial?.notes || '',
    bill: initial?.bill || null,
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [payerOpen, setPayerOpen] = useState(false);
  // Width of the typed amount, measured off-screen, so the input hugs its text
  // and the currency symbol stays snug beside it as the number grows.
  const [amountWidth, setAmountWidth] = useState(0);

  /** Update one field and clear its error. */
  const set = (key) => (val) => {
    setValues((v) => ({ ...v, [key]: val }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  /** Client-side checks mirroring the API, so most mistakes never round-trip. */
  const validate = () => {
    const next = {};
    const amount = Number(String(values.amount).replace(',', '.'));
    if (!values.amount || !Number.isFinite(amount) || amount <= 0) next.amount = 'Enter an amount greater than 0';
    if (!values.title.trim()) next.title = 'What was this for?';
    if (!values.paidBy) next.paidBy = 'Choose who paid';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async () => {
    setFormError('');
    if (!validate()) return;
    setSaving(true);
    try {
      await onSubmit(toFormData(values, initial?.bill));
    } catch (err) {
      setFormError(err.message);
      setSaving(false);
    }
  };

  // Saves from the tick in the header; submitLabel names it for screen readers.
  useHeaderSave({ onPress: submit, label: submitLabel, loading: saving });

  const payer = people.find((p) => p.id === values.paidBy) || null;
  const payerName = payer ? (payer.you ? 'You' : payer.name) : null;

  return (
    <FormScreen contentStyle={styles.content}>
      {/* Hero: what it was and how much. */}
      <Card style={styles.hero}>
        <CategoryIcon category={values.category} size={52} />

        <View style={styles.amountRow}>
          <Text style={[styles.symbol, { color: colors.textMuted }]}>{currencySymbol(currency)}</Text>
          <TextInput
            value={values.amount}
            onChangeText={(t) => set('amount')(t.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.primary}
            autoFocus={!initial}
            accessibilityLabel="Amount"
            style={[styles.amount, webReset, { color: colors.text, width: Math.max(amountWidth + 6, 32) }]}
          />
        </View>
        {/* Invisible copy of the amount, used only to measure its width. */}
        <Text
          style={[styles.amount, styles.measure]}
          onLayout={(e) => setAmountWidth(e.nativeEvent.layout.width)}
          numberOfLines={1}
          aria-hidden
        >
          {values.amount || '0'}
        </Text>
        {errors.amount ? <Text style={[styles.error, { color: colors.danger }]}>{errors.amount}</Text> : null}

        <View style={[styles.heroDivider, { backgroundColor: colors.border }]} />

        <TextInput
          value={values.title}
          onChangeText={set('title')}
          placeholder="What was it for?"
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
          maxLength={100}
          accessibilityLabel="Title"
          style={[styles.title, webReset, { color: colors.text }]}
        />
        {errors.title ? <Text style={[styles.error, { color: colors.danger }]}>{errors.title}</Text> : null}
      </Card>

      <View style={styles.group}>
        <SectionTitle>Category</SectionTitle>
        <CategoryPicker value={values.category} onChange={set('category')} />
      </View>

      <View style={styles.group}>
        <SectionTitle>Details</SectionTitle>
        <Card>
          <DetailRow
            icon="person-outline"
            label="Paid by"
            onPress={() => setPayerOpen(true)}
            a11y={payerName ? `Paid by ${payerName}. Tap to change.` : 'Choose who paid'}
          >
            {payer ? (
              <>
                <Avatar name={payer.name} size={24} />
                <Text style={[styles.rowText, { color: colors.text }]} numberOfLines={1}>{payerName}</Text>
              </>
            ) : (
              <Text style={[styles.rowText, { color: errors.paidBy ? colors.danger : colors.textFaint }]}>Choose</Text>
            )}
          </DetailRow>
          <DetailRow icon="calendar-outline" label="Date" last>
            <InlineDate value={values.date} onChange={set('date')} />
          </DetailRow>
        </Card>
        {errors.paidBy ? <Text style={[styles.error, styles.errorLeft, { color: colors.danger }]}>{errors.paidBy}</Text> : null}
      </View>

      <View style={styles.group}>
        <SectionTitle>Notes</SectionTitle>
        <Card style={styles.notesCard}>
          <TextInput
            value={values.notes}
            onChangeText={set('notes')}
            placeholder="Anything worth remembering"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.primary}
            multiline
            maxLength={1000}
            accessibilityLabel="Notes"
            style={[styles.notes, webReset, { color: colors.text }]}
          />
        </Card>
      </View>

      <View style={styles.group}>
        <SectionTitle>Bill</SectionTitle>
        <BillPicker value={values.bill} onChange={set('bill')} label={null} />
      </View>

      {formError ? <Text style={[styles.formError, { color: colors.danger }]}>{formError}</Text> : null}

      <PersonSheet
        visible={payerOpen}
        onClose={() => setPayerOpen(false)}
        people={people}
        value={values.paidBy}
        onChange={set('paidBy')}
        title="Paid by"
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.xl },
  group: { gap: spacing.sm },

  // Hero card.
  hero: { alignItems: 'center', paddingTop: spacing.xl, paddingBottom: spacing.md, paddingHorizontal: spacing.lg, gap: spacing.sm },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', maxWidth: '100%', marginTop: spacing.xs },
  symbol: { fontSize: 28, fontWeight: '600', marginRight: spacing.xs },
  amount: { fontSize: 44, fontWeight: '800', letterSpacing: -1, paddingVertical: 0, textAlign: 'left' },
  measure: { position: 'absolute', opacity: 0, left: 0, top: 0 },
  heroDivider: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth, marginTop: spacing.sm },
  title: { alignSelf: 'stretch', textAlign: 'center', fontSize: font.title, fontWeight: '600', paddingVertical: spacing.sm },

  // Details rows.
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg },
  rowIcon: { width: 30, height: 30, borderRadius: radius.sm + 2, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: font.body, fontWeight: '500' },
  rowValue: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm },
  rowText: { fontSize: font.body, fontWeight: '600', flexShrink: 1 },

  // Notes.
  notesCard: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  notes: { minHeight: 96, fontSize: font.body, lineHeight: 21, textAlignVertical: 'top', paddingVertical: spacing.sm },

  error: { fontSize: font.caption, textAlign: 'center' },
  errorLeft: { textAlign: 'left', paddingHorizontal: spacing.xs },
  formError: { fontSize: font.small, textAlign: 'center' },
});
