/**
 * Form pickers:
 *
 *   <DateField label value onChange />                    native date picker in a labelled box
 *   <InlineDate value onChange />                         just the tappable date, for a list row
 *   <CategoryPicker value onChange />                     wrapping pill chips of categories
 *   <PersonPicker people value onChange />                who paid; tap to pick in a sheet
 *   <PersonSheet visible onClose people value onChange title />  the bottom sheet on its own
 *
 * On Android the date picker is a system dialog opened imperatively; on iOS
 * it is the compact inline control that pops a calendar.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { CATEGORIES } from '@/lib/categories';
import { formatDate } from '@/lib/format';
import { Avatar } from '@/components/bits';
import { BottomSheet } from '@/components/bottom-sheet';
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

/**
 * Just the date value, with no box or label, for a settings-style row: the
 * formatted date in the primary colour; tapping it opens the platform's
 * calendar (an invisible <input type="date"> on web, the system dialog on
 * Android, the compact inline control on iOS). `value` is a Date.
 * @param {{ value: Date, onChange: (d: Date) => void }} props
 */
export function InlineDate({ value, onChange }) {
  const { colors, scheme } = useTheme();
  const inputRef = useRef(null);

  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={value}
        mode="date"
        display="compact"
        themeVariant={scheme}
        accentColor={colors.primary}
        onChange={(_e, date) => date && onChange(date)}
      />
    );
  }

  /** Open the calendar: the browser's picker on web, the system dialog on Android. */
  const open = () => {
    if (Platform.OS === 'web') {
      const el = inputRef.current;
      if (el && typeof el.showPicker === 'function') el.showPicker();
      else el?.focus();
      return;
    }
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      onChange: (event, date) => {
        if (event.type === 'set' && date) onChange(date);
      },
    });
  };

  return (
    <Pressable onPress={open} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Date: ${formatDate(value)}. Tap to change.`}>
      <Text style={[styles.inlineValue, { color: colors.primary }]}>{formatDate(value)}</Text>
      {Platform.OS === 'web' ? (
        <input
          ref={inputRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={toInputDate(value)}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return;
            const [y, m, d] = v.split('-').map(Number);
            onChange(new Date(y, m - 1, d));
          }}
          style={{ position: 'absolute', inset: 0, opacity: 0, pointerEvents: 'none', colorScheme: scheme }}
        />
      ) : null}
    </Pressable>
  );
}

/**
 * Pick one category from wrapping pill chips (icon + name). The chosen chip
 * is tinted in the category's colour. No label: the caller titles the group.
 */
export function CategoryPicker({ value, onChange }) {
  const { colors } = useTheme();
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {CATEGORIES.map((cat) => {
        const selected = cat.key === value;
        return (
          <Pressable
            key={cat.key}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={cat.label}
            onPress={() => onChange(cat.key)}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? cat.color + '1A' : colors.surface,
                borderColor: selected ? cat.color : colors.border,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons name={cat.icon} size={16} color={cat.color} />
            <Text style={[styles.chipLabel, { color: selected ? colors.text : colors.textMuted }, selected && styles.chipLabelOn]}>
              {cat.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Bottom sheet listing everyone to pick one person. "You" is listed first.
 * @param {{ visible: boolean, onClose: () => void, people: {id: string, name: string, you?: boolean}[],
 *           value: string|null, onChange: (id: string) => void, title: string }} props
 */
export function PersonSheet({ visible, onClose, people, value, onChange, title }) {
  const { colors } = useTheme();
  const ordered = [...people].sort((a, b) => (b.you ? 1 : 0) - (a.you ? 1 : 0));

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text style={[styles.sheetTitle, { color: colors.text }]}>{title}</Text>
      <ScrollView style={styles.sheetList} bounces={false}>
        {ordered.map((p) => {
          const isSel = p.id === value;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSel }}
              onPress={() => {
                onChange(p.id);
                onClose();
              }}
              style={({ pressed }) => [styles.personRow, pressed && { backgroundColor: colors.surfaceAlt }]}
            >
              <Avatar name={p.name} size={32} />
              <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>{p.you ? 'You' : p.name}</Text>
              {isSel ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

/**
 * Pick who paid. `people` is [{ id, name, you? }], `value` is a person id.
 * Shows the current choice as a single field — your own entry reads "You" —
 * and tapping it opens a PersonSheet to pick a different payer.
 */
export function PersonPicker({ people, value, onChange, label = 'Paid by' }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = people.find((p) => p.id === value) || null;
  const nameOf = (p) => (p.you ? 'You' : p.name);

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
      <PersonSheet visible={open} onClose={() => setOpen(false)} people={people} value={value} onChange={onChange} title={label} />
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
  inlineValue: { fontSize: font.body, fontWeight: '600' },
  // Category chips.
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipLabel: { fontSize: font.small, fontWeight: '500' },
  chipLabelOn: { fontWeight: '700' },
  // "Paid by" selector: the field shows the current payer; the sheet lists everyone.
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
