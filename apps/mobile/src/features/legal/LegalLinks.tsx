import { LEGAL_DOCS, type LegalDoc } from '@mila/shared';
import { router } from 'expo-router';
import { Linking, Text, View } from 'react-native';
import { Cell, Group, T } from '../../components/ui';
import { useLegal } from '../../state/queries';

const DOCS: LegalDoc[] = ['terms', 'privacy', 'guidelines'];
const open = (doc: LegalDoc) => router.push(`/legal/${doc}`);

/** The three documents, and whom to contact about a complaint (S05). */
export function LegalLinks({ contact }: { contact?: boolean }) {
  const legal = useLegal();
  const c = legal.data?.contact;
  return (
    <Group>
      {DOCS.map((d, i) => <Cell key={d} first={i === 0} label={LEGAL_DOCS[d].title} onPress={() => open(d)} />)}
      {contact && c ? <Cell label="Grievance officer" value={c.officer} onPress={() => void Linking.openURL(`mailto:${c.email}`)} /> : null}
    </Group>
  );
}

/** One line for the Welcome screen: people can read the notice before they give a phone number. */
export function LegalLine() {
  const link = { textDecorationLine: 'underline' } as const;
  return (
    <View style={{ alignItems: 'center' }}>
      <T v="cap" color="rgba(255,255,255,0.75)" style={{ textAlign: 'center' }}>
        Read our <Text style={link} accessibilityRole="link" onPress={() => open('terms')}>Terms</Text> and{' '}
        <Text style={link} accessibilityRole="link" onPress={() => open('privacy')}>Privacy Notice</Text>.
      </T>
    </View>
  );
}
