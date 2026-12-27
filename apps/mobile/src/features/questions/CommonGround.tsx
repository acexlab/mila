import { View } from 'react-native';
import { Icon } from '../../components/Icon';
import { T } from '../../components/ui';
import { brand, font } from '../../theme';

/** Lines about what two people answered the same. */
export function CommonGround({ lines, color, limit = 3 }: { lines: string[]; color: string; limit?: number }) {
  if (!lines.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {lines.slice(0, limit).map((l) => (
        <View key={l} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <View style={{ paddingTop: 3 }}><Icon name="heart" size={14} color={brand.warm1} /></View>
          <T v="sub" color={color} style={{ flexShrink: 1, fontFamily: font.semibold }}>{l}</T>
        </View>
      ))}
    </View>
  );
}
