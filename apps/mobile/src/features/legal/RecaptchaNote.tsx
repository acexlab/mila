import { Linking } from 'react-native';
import { T } from '../../components/ui';

const open = (path: string) => () => void Linking.openURL(`https://policies.google.com/${path}`);

/** Google asks for this text wherever its badge is hidden (public/web.css). */
export function RecaptchaNote() {
  return (
    <T v="cap">
      We send the code through Google, which checks with reCAPTCHA that you're a person. Google's{' '}
      <T v="cap" style={{ textDecorationLine: 'underline' }} accessibilityRole="link" onPress={open('privacy')}>Privacy Policy</T> and{' '}
      <T v="cap" style={{ textDecorationLine: 'underline' }} accessibilityRole="link" onPress={open('terms')}>Terms</T> apply.
    </T>
  );
}
