import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import { src } from '../lib/img';
import { useMe } from '../state/queries';
import { brand, font } from '../theme';
import { Gradient, T } from './ui';

/** Fills its parent with the signed-in person's main photo, or their initial until one is approved. */
export function MyPhoto({ size, offset = 0 }: { size: number; offset?: number }) {
  const me = useMe().data;
  const photo = me?.photos.find((p) => p.state === 'approved');
  return photo ? <Image source={src(photo.url)} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : (
    <>
      <Gradient colors={brand.grad} style={StyleSheet.absoluteFill} />
      <T color="#fff" style={{ fontFamily: font.displayHeavy, fontSize: size, lineHeight: size * 1.2, marginRight: offset }}>{me?.profile.firstName?.[0] ?? 'M'}</T>
    </>
  );
}
