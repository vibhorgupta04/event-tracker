/**
 * Profile (route: /profile)
 *
 *   - Name and display currency: PATCH /me
 *   - Email and mobile: both are sign-in methods, so adding or changing one
 *     sends a code to the new address (POST /auth/otp/request) and saves it
 *     only once the code checks out (POST /me/contact). Either can be
 *     removed as long as the other remains (DELETE /me/contact/:field).
 *   - Password: set one, or change it with the current one (POST /me/password).
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Avatar, Card, SectionTitle } from '@/components/bits';
import { Button } from '@/components/button';
import { useHeaderSave } from '@/components/header-buttons';
import { TextField } from '@/components/text-field';
import { FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { font, radius, spacing } from '@/theme';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'AUD', 'CAD', 'SGD', 'JPY'];

/**
 * Add / change / remove one contact method with code verification.
 * @param {{ field: 'email'|'phone' }} props
 */
function ContactEditor({ field }) {
  const { colors } = useTheme();
  const { user, setUser } = useAuth();
  const current = user?.[field];
  const isEmail = field === 'email';
  const label = isEmail ? 'Email' : 'Mobile number';

  const [step, setStep] = useState('idle'); // idle | enter | code
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStep('idle');
    setValue('');
    setCode('');
    setDevCode('');
    setError('');
  };

  /** Send a code to the new address. */
  const sendCode = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/auth/otp/request', { [field]: value.trim() });
      setDevCode(res.devCode || '');
      setStep('code');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  /** Verify and save. */
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/me/contact', { [field]: value.trim(), code });
      setUser(res.user);
      reset();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  /** Remove this method (the server keeps at least one). */
  const remove = () =>
    alert(`Remove ${label.toLowerCase()}?`, `You won't be able to sign in with ${current} any more.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            const res = await api.del(`/me/contact/${field}`);
            setUser(res.user);
          } catch (err) {
            alert('Cannot remove', err.message);
          }
        },
      },
    ]);

  return (
    <View style={styles.contact}>
      <View style={styles.contactTop}>
        <View style={styles.flex}>
          <Text style={[styles.contactLabel, { color: colors.textMuted }]}>{label}</Text>
          <Text style={[styles.contactValue, { color: current ? colors.text : colors.textFaint }]}>{current || 'Not added'}</Text>
        </View>
        {step === 'idle' ? (
          <View style={styles.contactActions}>
            {current && (isEmail ? user?.phone : user?.email) ? (
              <Pressable onPress={remove} hitSlop={8}>
                <Text style={[styles.link, { color: colors.danger }]}>Remove</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setStep('enter')} hitSlop={8}>
              <Text style={[styles.link, { color: colors.primary }]}>{current ? 'Change' : 'Add'}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {step !== 'idle' ? (
        <View style={styles.contactForm}>
          <TextField
            value={value}
            onChangeText={setValue}
            editable={step === 'enter'}
            placeholder={isEmail ? 'new@example.com' : '+91 98765 43210'}
            keyboardType={isEmail ? 'email-address' : 'phone-pad'}
            autoCapitalize="none"
            autoFocus
          />
          {step === 'code' ? (
            <>
              {devCode ? <Text style={[styles.dev, { color: colors.primary, backgroundColor: colors.primarySoft }]}>Dev mode code: {devCode}</Text> : null}
              <TextField
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit code"
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                maxLength={6}
              />
            </>
          ) : null}
          {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
          <View style={styles.contactButtons}>
            <Button title="Cancel" variant="secondary" onPress={reset} compact style={styles.flex} />
            {step === 'enter' ? (
              <Button title="Send code" onPress={sendCode} loading={busy} disabled={!value.trim()} compact style={styles.flex} />
            ) : (
              <Button title="Verify" onPress={confirm} loading={busy} disabled={code.length !== 6} compact style={styles.flex} />
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const MIN_PASSWORD = 8; // matches the API (utils/password.js)

/** Set the account's password, or change it (needs the current one). */
function PasswordEditor() {
  const { colors } = useTheme();
  const { user, setUser } = useAuth();
  const hasPassword = Boolean(user?.hasPassword);

  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setCurrent('');
    setNext('');
    setConfirm('');
    setError('');
  };

  /** Check the fields locally, then save. */
  const save = async () => {
    if (hasPassword && !current) return setError('Enter your current password');
    if (next.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters`);
    if (next !== confirm) return setError('The passwords do not match');
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/me/password', { password: next, currentPassword: hasPassword ? current : undefined });
      setUser(res.user);
      close();
      alert('Password saved', 'You can now sign in with your email or mobile number and this password.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const secure = { secureTextEntry: true, autoCapitalize: 'none', maxLength: 128 };

  return (
    <View style={styles.contact}>
      <View style={styles.contactTop}>
        <View style={styles.flex}>
          <Text style={[styles.contactLabel, { color: colors.textMuted }]}>Password</Text>
          <Text style={[styles.contactValue, { color: hasPassword ? colors.text : colors.textFaint }]}>{hasPassword ? '••••••••' : 'Not set'}</Text>
        </View>
        {!open ? (
          <Pressable onPress={() => setOpen(true)} hitSlop={8}>
            <Text style={[styles.link, { color: colors.primary }]}>{hasPassword ? 'Change' : 'Set'}</Text>
          </Pressable>
        ) : null}
      </View>

      {open ? (
        <View style={styles.contactForm}>
          {hasPassword ? (
            <TextField value={current} onChangeText={setCurrent} placeholder="Current password" autoComplete="current-password" textContentType="password" autoFocus {...secure} />
          ) : null}
          <TextField value={next} onChangeText={setNext} placeholder={`New password (${MIN_PASSWORD}+ characters)`} autoComplete="new-password" textContentType="newPassword" autoFocus={!hasPassword} {...secure} />
          <TextField value={confirm} onChangeText={setConfirm} placeholder="Confirm new password" autoComplete="new-password" textContentType="newPassword" onSubmitEditing={save} {...secure} />
          {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
          <View style={styles.contactButtons}>
            <Button title="Cancel" variant="secondary" onPress={close} compact style={styles.flex} />
            <Button title="Save" onPress={save} loading={busy} compact style={styles.flex} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default function Profile() {
  const { colors } = useTheme();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [currency, setCurrency] = useState(user?.currency || 'INR');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const dirty = name.trim() !== (user?.name || '') || currency !== user?.currency;

  /** Save name and currency. */
  const save = async () => {
    if (!name.trim()) {
      setError('Name cannot be empty');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.patch('/me', { name: name.trim(), currency });
      setUser(res.user);
      router.back();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  // Saves from the tick in the header, enabled once something has changed.
  useHeaderSave({ onPress: save, label: 'Save profile', loading: saving, disabled: !dirty });

  return (
    <FormScreen>
      <View style={styles.avatarWrap}>
        <Avatar name={name || user?.email || user?.phone} size={80} />
      </View>

      <TextField label="Name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" maxLength={80} error={error} />

      <View style={styles.group}>
        <SectionTitle>Currency</SectionTitle>
        <View style={styles.currencies}>
          {CURRENCIES.map((c) => {
            const active = c === currency;
            return (
              <Pressable
                key={c}
                onPress={() => setCurrency(c)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[
                  styles.currency,
                  { backgroundColor: active ? colors.primarySoft : colors.surface, borderColor: active ? colors.primary : colors.border },
                ]}
              >
                <Text style={[styles.currencyText, { color: active ? colors.text : colors.textMuted }]}>{c}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.group}>
        <SectionTitle>Sign-in methods</SectionTitle>
        <Card>
          <ContactEditor field="phone" />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <ContactEditor field="email" />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <PasswordEditor />
        </Card>
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  avatarWrap: { alignItems: 'center', paddingVertical: spacing.sm },
  group: { gap: spacing.sm },
  currencies: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  currency: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1 },
  currencyText: { fontSize: font.small, fontWeight: '600' },
  contact: { padding: spacing.lg, gap: spacing.md },
  contactTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  contactLabel: { fontSize: font.caption + 1 },
  contactValue: { fontSize: font.body, fontWeight: '500', marginTop: 2 },
  contactActions: { flexDirection: 'row', gap: spacing.lg },
  link: { fontSize: font.body, fontWeight: '600' },
  contactForm: { gap: spacing.sm },
  contactButtons: { flexDirection: 'row', gap: spacing.sm },
  dev: { fontSize: font.small, fontWeight: '600', padding: spacing.sm, borderRadius: radius.sm, textAlign: 'center', overflow: 'hidden' },
  error: { fontSize: font.small },
  divider: { height: StyleSheet.hairlineWidth },
});
