/**
 * Form pickers:
 *
 *   <DateField label value onChange />                    native date picker
 *   <CategoryPicker value onChange />                     grid of category icons
 *   <PersonPicker people value onChange />                chips, one person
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

/** Pick who paid. `people` is [{ id, name }], `value` is a person id. */
export function PersonPicker({ people, value, onChange, label = 'Paid by' }) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {people.map((p) => {
          const selected = p.id === value;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(p.id)}
              style={[
                styles.chip,
                { backgroundColor: selected ? colors.primarySoft : colors.surface, borderColor: selected ? colors.primary : colors.border },
              ]}
            >
              <Avatar name={p.name} size={24} />
              <Text style={[styles.chipText, { color: selected ? colors.text : colors.textMuted }]}>{p.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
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
  chips: { gap: spacing.sm, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.xs,
    paddingRight: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipText: { fontSize: font.small, fontWeight: '500' },
});
