/**
 * ExpenseForm:
 *
 *   The add / edit form for one expense: amount, title, who paid, category,
 *   date, notes and a bill photo. Used by expense/new and expense/[id]/edit.
 *
 *   <ExpenseForm people currency initial onSubmit submitLabel />
 *
 *   `onSubmit(formData)` gets a ready-to-send FormData (multipart, because a
 *   bill file may be attached) and returns a promise; the form shows the
 *   server's error message if it rejects.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { FormScreen } from '@/components/screen';
import { CategoryPicker, DateField, PersonPicker } from '@/components/pickers';
import { BillPicker } from '@/components/bill';
import { DEFAULT_CATEGORY } from '@/lib/categories';
import { font, spacing } from '@/theme';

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

  return (
    <FormScreen footer={<Button title={submitLabel} onPress={submit} loading={saving} />}>
      <TextField
        label="Amount"
        prefix={currencySymbol(currency)}
        value={values.amount}
        onChangeText={(t) => set('amount')(t.replace(/[^0-9.,]/g, ''))}
        keyboardType="decimal-pad"
        placeholder="0.00"
        autoFocus={!initial}
        error={errors.amount}
      />
      <TextField
        label="Title"
        value={values.title}
        onChangeText={set('title')}
        placeholder="e.g. Dinner, Cab, Decorations"
        maxLength={100}
        error={errors.title}
      />
      <View>
        <PersonPicker people={people} value={values.paidBy} onChange={set('paidBy')} />
        {errors.paidBy ? <Text style={[styles.error, { color: colors.danger }]}>{errors.paidBy}</Text> : null}
      </View>
      <CategoryPicker value={values.category} onChange={set('category')} />
      <DateField label="Date" value={values.date} onChange={set('date')} />
      <TextField
        label="Notes"
        value={values.notes}
        onChangeText={set('notes')}
        placeholder="Anything worth remembering"
        multiline
        maxLength={1000}
      />
      <BillPicker value={values.bill} onChange={set('bill')} />
      {formError ? <Text style={[styles.formError, { color: colors.danger }]}>{formError}</Text> : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: font.caption, marginTop: spacing.xs },
  formError: { fontSize: font.small, textAlign: 'center' },
});
