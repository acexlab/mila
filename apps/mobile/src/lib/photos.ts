import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { ApiError } from '../api/errors';

/**
 * Pick one photo and re-encode it on the device: max 1600px, JPEG. Re-encoding converts HEIC
 * and drops EXIF (including GPS) before anything leaves the phone. The server re-processes too.
 */
export async function pickPhoto(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [4, 5], quality: 1, exif: false });
  if (res.canceled || !res.assets[0]) return null;
  return reencode(res.assets[0]);
}

/** Front camera, no gallery. In a browser this opens the phone's camera; a computer offers a file instead. */
export async function takeSelfie(): Promise<string | null> {
  const allowed = await ImagePicker.requestCameraPermissionsAsync();
  if (!allowed.granted) throw new ApiError(0, 'FORBIDDEN', 'MILA needs the camera for this. Allow it in your phone settings, then try again.', false, 'camera');
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], cameraType: ImagePicker.CameraType.front, quality: 1, exif: false });
  return res.canceled || !res.assets[0] ? null : reencode(res.assets[0]);
}

async function reencode(a: ImagePicker.ImagePickerAsset): Promise<string> {
  const ctx = ImageManipulator.manipulate(a.uri);
  if ((a.width ?? 0) > 1600) ctx.resize({ width: 1600 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  return out.uri;
}
