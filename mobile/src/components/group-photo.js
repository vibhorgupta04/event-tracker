/**
 * Group photo:
 *
 *   <EventImage event size rounded />        show an event's photo, or a
 *                                            calendar fallback when it has none
 *   <GroupPhotoPicker event onUpdated />     set / replace / remove the photo
 *                                            (owner only; uploads immediately)
 *
 *   The stored photo is served by GET /events/:id/image, which needs the
 *   bearer token, so EventImage passes it as a header. `event.updatedAt`
 *   cache-busts the URL so a freshly changed photo is not shown stale.
 */
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { API_URL, api, getAuthToken } from '@/lib/api';
import { alert } from '@/lib/alert';
import { font, radius, spacing } from '@/theme';

// expo-image's fade-in leaves authorised (blob) images invisible on web, so
// fade only on native; on web the image simply appears.
const IMAGE_FADE = Platform.OS === 'web' ? undefined : 150;

/**
 * The event's photo, or a tinted calendar icon when there is none.
 * @param {{ event: object, size?: number, rounded?: boolean, style?: any }} props
 */
export function EventImage({ event, size = 48, rounded = true, style }) {
  const { colors } = useTheme();
  const shape = { width: size, height: size, borderRadius: rounded ? radius.pill : radius.md };

  if (event?.hasImage) {
    return (
      <Image
        source={{
          uri: `${API_URL}/events/${event.id}/image?v=${encodeURIComponent(event.updatedAt || '')}`,
          headers: { Authorization: `Bearer ${getAuthToken()}` },
        }}
        style={[shape, style]}
        contentFit="cover"
        transition={IMAGE_FADE}
      />
    );
  }
  return (
    <View style={[shape, styles.fallback, { backgroundColor: colors.primarySoft }, style]}>
      <Ionicons name="calendar-clear-outline" size={size * 0.46} color={colors.primary} />
    </View>
  );
}

/**
 * The picked asset as a value FormData can send. Native takes the RN
 * `{ uri, name, type }` shape; web needs a real Blob/File.
 * @param {{ uri: string, name: string, mimeType: string }} asset
 */
async function toUploadFile(asset) {
  if (Platform.OS !== 'web') return { uri: asset.uri, name: asset.name, type: asset.mimeType };
  const blob = await (await fetch(asset.uri)).blob();
  return new File([blob], asset.name, { type: asset.mimeType || blob.type });
}

/**
 * Ask permission and open the camera or the photo library, cropped square.
 * @param {'camera'|'library'} from
 * @returns {Promise<{ uri, name, mimeType }|null>}
 */
async function pickPhoto(from) {
  const permission =
    from === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    alert('Permission needed', `Allow ${from === 'camera' ? 'camera' : 'photo'} access to set a group photo.`);
    return null;
  }

  const options = { mediaTypes: ['images'], quality: 0.6, allowsEditing: true, aspect: [1, 1] };
  const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  return { uri: asset.uri, name: asset.fileName || `group-${Date.now()}.jpg`, mimeType: asset.mimeType || 'image/jpeg' };
}

/**
 * Big, tappable group photo with Change / Remove. Uploads straight away and
 * hands the refreshed event payload back via onUpdated.
 * @param {{ event: object, onUpdated: (data: object) => void }} props
 */
export function GroupPhotoPicker({ event, onUpdated }) {
  const { colors } = useTheme();

  /** Pick from a source and upload it as the new photo. */
  const change = async (from) => {
    const asset = await pickPhoto(from);
    if (!asset) return;
    try {
      const fd = new FormData();
      fd.append('image', await toUploadFile(asset));
      onUpdated(await api.patch(`/events/${event.id}/image`, fd));
    } catch (err) {
      alert('Could not update photo', err.message);
    }
  };

  /** Delete the current photo. */
  const remove = async () => {
    try {
      onUpdated(await api.del(`/events/${event.id}/image`));
    } catch (err) {
      alert('Could not remove photo', err.message);
    }
  };

  /** Offer camera / library (and Remove when a photo is set). */
  const choose = () =>
    alert('Group photo', undefined, [
      { text: 'Take photo', onPress: () => change('camera') },
      { text: 'Choose from library', onPress: () => change('library') },
      ...(event.hasImage ? [{ text: 'Remove photo', style: 'destructive', onPress: remove }] : []),
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <View style={styles.pickerWrap}>
      <Pressable onPress={choose} accessibilityLabel="Change group photo" style={styles.pickerPress}>
        <EventImage event={event} size={96} />
        <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.background }]}>
          <Ionicons name="camera" size={16} color={colors.primaryText} />
        </View>
      </Pressable>
      <Pressable onPress={choose} hitSlop={8}>
        <Text style={[styles.pickerLabel, { color: colors.primary }]}>{event.hasImage ? 'Change photo' : 'Add a photo'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
  pickerWrap: { alignItems: 'center', gap: spacing.sm },
  pickerPress: { position: 'relative' },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerLabel: { fontSize: font.body, fontWeight: '600' },
});
