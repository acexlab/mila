import { View } from 'react-native';
import { Icon } from '../../components/Icon';
import { brand } from '../../theme';

/** What the badge promises, and nothing more: it is not an ID, age or background check. */
export const VERIFIED_MEANS = 'Photos checked against a selfie';

export function VerifiedBadge({ size }: { size: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={VERIFIED_MEANS}>
      <Icon name="verified" size={size} color={brand.blue} />
    </View>
  );
}
