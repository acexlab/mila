import { randomUUID } from 'expo-crypto';

/** Client-generated ids for Idempotency-Key and clientMsgId. */
export const newId = () => randomUUID();
