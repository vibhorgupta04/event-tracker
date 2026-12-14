/**
 * Form pickers:
 *
 *   <DateField label value onChange />                    native date picker
 *   <CategoryPicker value onChange />                     grid of category icons
 *   <PersonPicker people value onChange />                who paid; tap to pick in a sheet
 *
 * On Android the date picker is a system dialog opened imperatively; on iOS
 * it is the compact inline control that pops a calendar.
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { CATEGORIES } from '@/lib/categories';
import { formatDate } from '@/lib/format';
import { Avatar } from '@/components/bits';
import { font, radius, spacing } from '@/theme';

/** Format a Date as the `YYYY-MM-DD` value an <input type="date"> expects, in local time. */
function toInputDate(d) {
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

// Inject once on web: hide the browser's own calendar glyph and spin buttons so
// only our themed icon shows, and keep the whole field tappable.
let dateStylesInjected = false;
function ensureWebDateStyles() {
  if (Platform.OS !== 'web' || dateStylesInjected || typeof document === 'undefined') return;
  dateStylesInjected = true;
  const el = document.createElement('style');
  el.setAttribute('data-app', 'date');
  el.textContent = `
    input.app-date::-webkit-calendar-picker-indicator { display: none; }
    input.app-date::-webkit-inner-spin-button,
    input.app-date::-webkit-clear-button { display: none; -webkit-appearance: none; }
    input.app-date { cursor: pointer; }
  `;
  document.head.appendChild(el);
}

/**
 * Web date field: our themed box wrapping a native <input type="date"> whose
 * default glyphs are hidden. Tapping anywhere in the box opens the calendar,
 * and focus draws the same branded ring as TextField.
 */
function WebDateField({ label, value, onChange, colors, scheme }) {
  const inputRef = useRef(null);
  const [focused, setFocused] = useState(false);

  useEffect(ensureWebDateStyles, []);

  // Open the native calendar from a tap anywhere in the box (not just the glyph).
  const openPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') el.showPicker();
    else el.focus();
  };

  return (
    <View style={styles.field}>
      {label ? <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text> : null}
      <Pressable
        onPress={openPicker}
        style={[
          styles.box,
          styles.webBox,
          { backgroundColor: colors.surface, borderColor: focused ? colors.primary : colors.border },
          focused && { boxShadow: `0 0 0 3px ${colors.primarySoft}` },
        ]}
      >
        <Ionicons name="calendar-outline" size={18} color={focused ? colors.primary : colors.textMuted} />
        <input
          ref={inputRef}
          className="app-date"
          type="date"
          value={toInputDate(value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return;
            const [y, m, d] = v.split('-').map(Number);
            onChange(new Date(y, m - 1, d));
          }}
          style={{
            flex: 1,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: colors.text,
            fontSize: font.body,
            fontFamily: 'inherit',
            colorScheme: scheme,
          }}
        />
      </Pressable>
    </View>
  );
}

/** A labelled date input. `value` is a Date. */
export function DateField({ label, value, onChange }) {
  const { colors, scheme } = useTheme();

  /** Android: open the system calendar dialog. */
  const openAndroid = () =>
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      onChange: (event, date) => {
        if (event.type === 'set' && date) onChange(date);
      },
    });

  // Web has no native datetimepicker; use the browser's own date input.
  if (Platform.OS === 'web') {
    return <WebDateField label={label} value={value} onChange={onChange} colors={colors} scheme={scheme} />;
  }

  return (
    <View style={styles.field}>
      {label ? <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text> : null}
      {Platform.OS === 'ios' ? (
        <View style={[styles.box, styles.iosBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="calendar-outline" size={18} color={colors.textMuted} />
          <Text style={[styles.value, { color: colors.text }]}>{formatDate(value)}</Text>
          <DateTimePicker
            value={value}
            mode="date"
            display="compact"
            themeVariant={scheme}
            accentColor={colors.primary}
            onChange={(_e, date) => date && onChange(date)}
          />
        </View>
      ) : (
        <Pressable onPress={openAndroid} style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="calendar-outline" size={18} color={colors.textMuted} />
          <Text style={[styles.value, { color: colors.text }]}>{formatDate(value)}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Pick one category from a wrapping grid of icons. */
export function CategoryPicker({ value, onChange }) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>Category</Text>
      <View style={styles.grid}>
        {CATEGORIES.map((cat) => {
          const selected = cat.key === value;
          return (
            <Pressable
              key={cat.key}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={cat.label}
              onPress={() => onChange(cat.key)}
              style={[
                styles.catItem,
                { backgroundColor: selected ? cat.color + '1F' : colors.surface, borderColor: selected ? cat.color : colors.border },
              ]}
            >
              <Ionicons name={cat.icon} size={22} color={cat.color} />
              <Text style={[styles.catLabel, { color: selected ? colors.text : colors.textMuted }]} numberOfLines={1}>
                {cat.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Pick who paid. `people` is [{ id, name, you? }], `value` is a person id.
 * Shows the current choice as a single field — your own entry reads "You" —
 * and tapping it opens a bottom sheet of everyone to pick a different payer.
 * "You" is always listed first.
 */
export function PersonPicker({ people, value, onChange, label = 'Paid by' }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  // Your own entry sorts first and reads "You" throughout this picker.
  const ordered = [...people].sort((a, b) => (b.you ? 1 : 0) - (a.you ? 1 : 0));
  const nameOf = (p) => (p.you ? 'You' : p.name);
  const selected = people.find((p) => p.id === value) || null;

  const choose = (p) => {
    onChange(p.id);
    setOpen(false);
  };

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={selected ? `${label}: ${nameOf(selected)}. Tap to change.` : 'Choose who paid'}
        style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        {selected ? (
          <>
            <Avatar name={selected.name} size={24} />
            <Text style={[styles.value, { color: colors.text }]} numberOfLines={1}>{nameOf(selected)}</Text>
          </>
        ) : (
          <Text style={[styles.value, { color: colors.textFaint }]}>Choose who paid</Text>
        )}
        <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        {/* Tap the backdrop to dismiss; the inner Pressable swallows taps on the sheet. */}
        <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: insets.bottom + spacing.sm }]}
            onPress={() => {}}
          >
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>{label}</Text>
            <ScrollView style={styles.sheetList} bounces={false}>
              {ordered.map((p) => {
                const isSel = p.id === value;
                return (
                  <Pressable
                    key={p.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSel }}
                    onPress={() => choose(p)}
                    style={({ pressed }) => [styles.personRow, pressed && { backgroundColor: colors.surfaceAlt }]}
                  >
                    <Avatar name={p.name} size={32} />
                    <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>{nameOf(p)}</Text>
                    {isSel ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs + 2 },
  label: { fontSize: font.small, fontWeight: '500' },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  iosBox: { justifyContent: 'space-between' },
  webBox: { minHeight: 46 },
  value: { flex: 1, fontSize: font.body },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  catItem: {
    width: '31.5%',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  catLabel: { fontSize: font.caption, fontWeight: '500' },
  // "Paid by" selector: the field shows the current payer; the sheet lists everyone.
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderTopLeftRadius: radius.lg + 6,
    borderTopRightRadius: radius.lg + 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    overflow: 'hidden',
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.pill, marginBottom: spacing.sm },
  sheetTitle: { fontSize: font.title, fontWeight: '700', textAlign: 'center', paddingVertical: spacing.sm },
  sheetList: { maxHeight: 340 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  personName: { flex: 1, fontSize: font.body, fontWeight: '500' },
});
