import { Image } from 'expo-image';
import { View } from 'react-native';
import type { Card } from '../../api';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { Button, Group, T } from '../../components/ui';
import { CommonGround } from '../questions/CommonGround';
import { VERIFIED_MEANS, VerifiedBadge } from '../photo-check/VerifiedBadge';
import { intentLabel } from '../../lib/format';
import { src } from '../../lib/img';
import { brand, font, useTheme } from '../../theme';

export function ProfileSheet({ card, open, onClose, onLike, onPass, onReport }: {
  card: Card | null; open: boolean; onClose: () => void; onLike: () => void; onPass: () => void; onReport: () => void;
}) {
  const { c } = useTheme();
  if (!card) return null;
  const shared = new Set(card.sharedInterestIds);
  return (
    <Sheet open={open} onClose={onClose} scroll>
      {card.photos.map((p) => (
        <Image key={p.id} source={src(p.url)} style={{ height: 320, borderRadius: 20 }} contentFit="cover" accessibilityLabel={`${card.firstName}'s photo`} />
      )).slice(0, 1)}
      <View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <T style={{ fontFamily: font.display, fontSize: 30, lineHeight: 36 }}>{card.firstName}, {card.age}</T>
          {card.verified ? <VerifiedBadge size={22} /> : null}
        </View>
        <T v="sub">{card.city} · {intentLabel(card.intent)}</T>
        {card.verified ? <T v="foot" color={brand.blue}>{VERIFIED_MEANS}</T> : null}
      </View>
      {card.commonGround.length ? (
        <Group style={{ paddingVertical: 16, paddingHorizontal: 18, gap: 10 }}>
          <T v="title3">You and {card.firstName}</T>
          <CommonGround lines={card.commonGround} color={c.label} />
        </Group>
      ) : null}
      {card.prompts.map((p) => (
        <Group key={p.promptId} style={{ paddingVertical: 16, paddingHorizontal: 18 }}>
          <T v="cap" color={brand.tint} style={{ fontFamily: font.bold, textTransform: 'uppercase', letterSpacing: 0.8 }}>{p.question}</T>
          <T style={{ fontFamily: font.display, fontSize: 21, lineHeight: 26, marginTop: 4 }}>{p.answer}</T>
        </Group>
      ))}
      {card.photos.slice(1).map((p) => <Image key={p.id} source={src(p.url)} style={{ height: 320, borderRadius: 20 }} contentFit="cover" />)}
      <View style={{ gap: 8 }}>
        <T v="sect">Interests</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {card.interests.map((t) => (
            <View key={t.id} style={{ borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: shared.has(t.id) ? brand.tint : c.elev }}>
              <T v="sub" color={shared.has(t.id) ? '#fff' : c.label}>{t.label}</T>
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button style={{ flex: 1 }} kind="grey" title="Pass" icon={<Icon name="x" size={20} color={c.label} />} onPress={onPass} />
        <Button style={{ flex: 1 }} kind="warm" title="Like" icon={<Icon name="heart" size={20} color="#fff" />} onPress={onLike} />
      </View>
      <Button kind="plain" textColor={brand.red} title={`Report or Block ${card.firstName}`} onPress={onReport} />
    </Sheet>
  );
}
