import { getApps, initializeApp, applicationDefault, type App } from 'firebase-admin/app';
import { loadEnv } from '../../config/env';

/**
 * Checking sign-ins needs only the project ID. Push and App Check also need GOOGLE_APPLICATION_CREDENTIALS
 * (a service account file outside the repo), which is read when they are first used.
 */
export function getFirebaseApp(): App {
  return getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: loadEnv().FIREBASE_PROJECT_ID });
}
