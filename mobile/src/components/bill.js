/**
 * Bills:
 *
 *   <BillPicker value onChange />   attach a bill photo from the camera or gallery
 *   <BillImage uri style />         show a stored bill (sends the session token)
 *
 *   `value` for BillPicker is one of:
 *     null                         no bill
 *     { uri, local: true, ... }    just picked, not uploaded yet
 *     { url, ... }                 already on the server
 *
 *   Stored bills are served by GET /expenses/:id/bill, which needs the
 *   bearer token, so BillImage passes it as a header.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { getAuthToken } from '@/lib/api';
import { alert } from '@/lib/alert';
import { font, radius, spacing } from '@/theme';

/** Image of a bill, local or remote. */
export function BillImage({ bill, style, contentFit = 'cover' }) {
  if (!bill) return null;
  const source = bill.local
    ? { uri: bill.uri }
    : { uri: bill.url, headers: { Authorization: `Bearer ${getAuthToken()}` } };
  return <Image source={source} style={style} contentFit={contentFit} transition={150} />;
}

/**
 * Ask permission and open the camera or the photo library.
 * @param {'camera'|'library'} from
 * @returns {Promise<object|null>}  the picked bill, or null if cancelled
 */
async function pickBill(from) {
  const permission =
    from === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    alert('Permission needed', `Allow ${from === 'camera' ? 'camera' : 'photo'} access in Settings to attach a bill.`);
    return null;
  }

  const options = { mediaTypes: ['images'], quality: 0.6, allowsEditing: false };
  const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  return {
    local: true,
    uri: asset.uri,
    name: asset.fileName || `bill-${Date.now()}.jpg`,
    mimeType: asset.mimeType || 'image/jpeg',
  };
}

/** Attach, preview, replace or remove a bill. */
export function BillPicker({ value, onChange }) {
  const { colors } = useTheme();

  /** Let the user choose a source. */
  const choose = () =>
    alert('Attach bill', undefined, [
      { text: 'Take photo', onPress: () => pickBill('camera').then((b) => b && onChange(b)) },
      { text: 'Choose from library', onPress: () => pickBill('library').then((b) => b && onChange(b)) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textMuted }]}>Bill</Text>
      {value ? (
        <View style={[styles.preview, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          {value.mimeType === 'application/pdf' ? (
            <View style={[styles.thumb, styles.pdf, { backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="document-text-outline" size={28} color={colors.textMuted} />
            </View>
          ) : (
            <BillImage bill={value} style={styles.thumb} />
          )}
          <View style={styles.previewActions}>
            <Pressable onPress={choose} hitSlop={8}>
              <Text style={[styles.action, { color: colors.primary }]}>Replace</Text>
            </Pressable>
            <Pressable onPress={() => onChange(null)} hitSlop={8}>
              <Text style={[styles.action, { color: colors.danger }]}>Remove</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          onPress={choose}
          style={({ pressed }) => [styles.add, { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }]}
        >
          <Ionicons name="receipt-outline" size={22} color={colors.textMuted} />
          <Text style={[styles.addText, { color: colors.textMuted }]}>Add a photo of the bill</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs + 2 },
  label: { fontSize: font.small, fontWeight: '500' },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 64,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.md,
  },
  addText: { fontSize: font.body },
  preview: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.sm, borderWidth: 1, borderRadius: radius.md },
  thumb: { width: 72, height: 72, borderRadius: radius.sm },
  pdf: { alignItems: 'center', justifyContent: 'center' },
  previewActions: { flexDirection: 'row', gap: spacing.xl },
  action: { fontSize: font.body, fontWeight: '600' },
});
