import type { ImageSource } from 'expo-image';
import type { Img } from '../api';

/** API photo URLs are short-lived signed URLs (cache by path); mock mode uses bundled assets. */
export const src = (i: Img | null | undefined): ImageSource | number | undefined =>
  i == null ? undefined : typeof i === 'string' ? { uri: i, cacheKey: i.split('?')[0] } : i;
