/**
 * Bills:
 *
 *   <BillPicker value onChange label />   attach a bill photo from the camera or gallery
 *                                         (label defaults to "Bill"; null hides it)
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
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { getAuthToken } from '@/lib/api';
import { alert } from '@/lib/alert';
import { font, radius, spacing } from '@/theme';

// expo-image's fade-in leaves authorised (blob) images invisible on web, so
// fade only on native; on web the image simply appears.
const IMAGE_FADE = Platform.OS === 'web' ? undefined : 150;

/** Image of a bill, local or remote. */
export function BillImage({ bill, style, contentFit = 'cover' }) {
  if (!bill) return null;
  const source = bill.local
    ? { uri: bill.uri }
    : { uri: bill.url, headers: { Authorization: `Bearer ${getAuthToken()}` } };
  return <Image source={source} style={style} contentFit={contentFit} transition={IMAGE_FADE} />;
}

/** File extension -> MIME type, used on web when the browser reports none. */
const EXT_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
};

/**
 * Best-effort MIME type for a web File. Browsers leave `file.type` empty for
 * some files (notably iPhone HEIC), so fall back to the extension, then JPEG.
 * @param {File} file
 * @returns {string}
 */
function mimeOf(file) {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase();
  return (ext && EXT_MIME[ext]) || 'image/jpeg';
}

/**
 * Web picker: open a native file dialog directly. We bypass expo-image-picker
 * on web because it throws on files whose MIME the browser reports as empty,
 * and because the upload needs the real File object (see expense-form).
 * @param {'camera'|'library'} from
 * @returns {Promise<object|null>}
 */
function pickBillWeb(from) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,application/pdf';
    if (from === 'camera') input.capture = 'environment'; // opens the camera on mobile web; ignored on desktop
    input.addEventListener('change', () => {
      const picked = input.files?.[0];
      if (!picked) return resolve(null);
      // Re-tag the blob with a known MIME so the multipart part carries a
      // Content-Type the backend's file filter accepts.
      const mimeType = mimeOf(picked);
      const file = picked.type === mimeType ? picked : new File([picked], picked.name, { type: mimeType });
      resolve({ local: true, uri: URL.createObjectURL(file), name: file.name, mimeType, file });
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/**
 * Ask permission and open the camera or the photo library.
 * Exported as `scanBill` for the event screen's quick-scan shortcut.
 * @param {'camera'|'library'} from
 * @returns {Promise<object|null>}  the picked bill, or null if cancelled
 */
async function pickBill(from) {
  if (Platform.OS === 'web') return pickBillWeb(from);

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

/**
 * Open the camera (or the web file picker with the camera hint) to grab a
 * single bill image/PDF. Returns the picked bill or null on cancel.
 */
export function scanBill() {
  return pickBill('camera');
}

/** Attach, preview, replace or remove a bill. */
export function BillPicker({ value, onChange, label = 'Bill' }) {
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
      {label ? <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text> : null}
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
