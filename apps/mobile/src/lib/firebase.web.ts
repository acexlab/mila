import type * as Native from './firebase';

/** The web preview has no Firebase: sign-in uses the server's own codes. */
export const firebaseOn: typeof Native.firebaseOn = false;
export const sendSms: typeof Native.sendSms = async () => undefined;
export const confirmSms: typeof Native.confirmSms = async () => undefined;
export const smsProof: typeof Native.smsProof = async () => '';
export const forgetSms: typeof Native.forgetSms = async () => undefined;
export const onSmsRead: typeof Native.onSmsRead = () => () => undefined;
export const appCheckToken: typeof Native.appCheckToken = async () => null;
export const pushState: typeof Native.pushState = async () => 'none';
export const askForPush: typeof Native.askForPush = async () => 'none';
export const followPush: typeof Native.followPush = () => () => undefined;
