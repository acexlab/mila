import { getApps, initializeApp, applicationDefault, type App } from 'firebase-admin/app';

/** Uses GOOGLE_APPLICATION_CREDENTIALS (service account file outside the repo). */
export function getFirebaseApp(): App {
  return getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
}
