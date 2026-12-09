import { Redirect } from 'expo-router';
import { Loading } from '../components/ui';
import { nextOnboardingStep, useMe } from '../state/queries';

/** Signed-in entry: resume onboarding where the server says, else go to Discover. */
export default function Index() {
  const me = useMe();
  if (!me.data) return <Loading />;
  const step = nextOnboardingStep(me.data);
  return <Redirect href={step ?? '/(tabs)/discover'} />;
}
