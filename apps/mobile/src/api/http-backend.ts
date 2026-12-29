import { PHOTO_CHECK_CONSENT_VERSION, PRIVATE_ANSWERS_CONSENT_VERSION, RELIGION_CONSENT_VERSION, type OtpStartResult, type TokenPair } from '@mila/shared';
import { Platform } from 'react-native';
import { confirmSms, forgetSms, onSmsRead, sendSms, smsProof } from '../lib/firebase';
import { api, refreshOnce, saveSession } from './client';
import { API_URL } from './config';
import { ApiError } from './errors';
import { tokens } from './tokens';
import type { Backend } from './types';

const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';

/** The number whose code comes by SMS. The server decides, because test numbers use its own code. */
let smsTo: string | null = null;
let trading: Promise<TokenPair> | null = null;
/** Trades Firebase's proof of the number for our own session. One at a time: Android may read the SMS while someone types it. */
const signInWithProof = () =>
  (trading ??= (async () => {
    const pair = await api<TokenPair>('/v1/auth/firebase', {
      method: 'POST', auth: false, body: { idToken: await smsProof(), deviceId: await tokens.deviceId(), platform },
    });
    await saveSession(pair);
    await forgetSms();
    return pair;
  })().finally(() => (trading = null)));

async function put(to: { uploadUrl: string; headers: Record<string, string> }, body: Blob) {
  const r = await fetch(to.uploadUrl, { method: 'PUT', headers: to.headers, body });
  if (!r.ok) throw new ApiError(r.status, 'DEPENDENCY_DOWN', 'Upload failed. Try again.', true, 'upload');
}

export const httpBackend: Backend = {
  async startOtp(phone) {
    const r = await api<OtpStartResult>('/v1/auth/otp/start', { method: 'POST', body: { phone }, auth: false });
    smsTo = r.via === 'sms' ? phone : null;
    if (r.via === 'code') return { devCode: r.devCode };
    await sendSms(phone, r.firebase);
    return {};
  },
  async verifyOtp(phone, code) {
    if (smsTo === phone) {
      await confirmSms(phone, code);
      return signInWithProof();
    }
    const pair = await api<TokenPair>('/v1/auth/otp/verify', {
      method: 'POST', auth: false, body: { phone, code, deviceId: await tokens.deviceId(), platform },
    });
    await saveSession(pair);
    return pair;
  },
  onAutoSignIn: (done) => onSmsRead(() => void signInWithProof().then(done, () => undefined)),
  savePushToken: async (token) => void (await api('/v1/me/push-tokens', { method: 'POST', body: { token, platform } })),
  async restore() {
    if (!(await tokens.getRefresh())) return false;
    try {
      return await refreshOnce();
    } catch {
      return false;
    }
  },
  async logout() {
    await api('/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    await tokens.clear();
  },
  me: () => api('/v1/me'),
  catalog: () => api('/v1/catalog', { auth: false }),
  legal: () => api('/v1/legal/current', { auth: false }),
  ageCheck: async (birthDate) => void (await api('/v1/me/age-check/start', { method: 'POST', body: { birthDate } })),
  saveProfile: async (p) => void (await api('/v1/me/profile', { method: 'PATCH', body: p })),
  savePrompts: async (prompts) => void (await api('/v1/me/prompts', { method: 'PUT', body: { prompts } })),
  saveInterests: async (interestIds) => void (await api('/v1/me/interests', { method: 'PUT', body: { interestIds } })),
  savePreferences: async (p) => void (await api('/v1/me/preferences', { method: 'PATCH', body: p })),
  async acceptConsents() {
    const v = (await this.legal()).versions;
    await api('/v1/me/consents', { method: 'POST', body: { consents: Object.entries(v).map(([doc, version]) => ({ doc, version })) } });
  },
  async uploadPhoto(uri, position) {
    const blob = await (await fetch(uri)).blob();
    const up = await api<{ photoId: string; uploadUrl: string; headers: Record<string, string> }>('/v1/me/photos/upload-url', {
      method: 'POST', body: { contentType: 'image/jpeg', sizeBytes: blob.size, position },
    });
    await put(up, blob);
    await api(`/v1/me/photos/${up.photoId}/complete`, { method: 'POST' });
  },
  startPhotoCheck: () => api('/v1/me/photo-check/start', { method: 'POST', body: { consentVersion: PHOTO_CHECK_CONSENT_VERSION } }),
  async sendSelfie(check, uri) {
    await put(check, await (await fetch(uri)).blob());
    await api('/v1/me/photo-check/submit', { method: 'POST' });
  },
  deletePhotoCheck: async () => void (await api('/v1/me/photo-check', { method: 'DELETE' })),
  candidates: (cursor) => api(`/v1/discover/candidates${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  swipe: (targetId, action, key) => api('/v1/discover/swipes', { method: 'POST', body: { targetId, action }, idempotencyKey: key }),
  undo: () => api('/v1/discover/undo', { method: 'POST' }),
  matches: () => api('/v1/matches'),
  messages: async (id) => (await api<{ messages: [] }>(`/v1/matches/${id}/messages`)).messages,
  send: (id, clientMsgId, body) => api(`/v1/matches/${id}/messages`, { method: 'POST', body: { clientMsgId, body } }),
  markRead: async (id) => void (await api(`/v1/matches/${id}/read`, { method: 'POST' })),
  block: async (userId) => void (await api('/v1/blocks', { method: 'POST', body: { userId } })),
  report: async (p) => void (await api('/v1/reports', { method: 'POST', body: p })),
  setPaused: async (paused) => void (await api(paused ? '/v1/me/pause' : '/v1/me/unpause', { method: 'POST' })),
  async deleteAccount() {
    await api('/v1/me', { method: 'DELETE' });
    await tokens.clear();
  },
  grievance: async (p) => void (await api('/v1/me/grievances', { method: 'POST', body: p })),
  grievances: () => api('/v1/me/grievances'),
  appeal: async (message) => void (await api('/v1/me/appeals', { method: 'POST', body: { message } })),
  requestExport: () => api('/v1/me/export', { method: 'POST' }),
  exportStatus: () => api('/v1/me/export'),
  liveJoin: async (mode) => void (await api(`/v1/live/${mode}/join`, { method: 'POST' })),
  liveLeaveQueue: async (mode) => void (await api(`/v1/live/${mode}/join`, { method: 'DELETE' })),
  liveHeartbeat: async () => void (await api('/v1/live/heartbeat', { method: 'POST' })),
  liveCurrent: () => api('/v1/live/current'),
  liveSession: (id) => api(`/v1/live/sessions/${id}`),
  liveLeave: async (id) => void (await api(`/v1/live/sessions/${id}/leave`, { method: 'POST' })),
  liveAudioToken: (id) => api(`/v1/live/sessions/${id}/token`, { method: 'POST' }),
  liveSkip: async (id) => void (await api(`/v1/live/sessions/${id}/skip`, { method: 'POST' })),
  liveLike: (id) => api(`/v1/live/sessions/${id}/like`, { method: 'POST' }),
  liveDecide: (id, decision) => api(`/v1/live/sessions/${id}/decision`, { method: 'POST', body: { decision } }),
  liveMessages: (id, after) => api(`/v1/live/sessions/${id}/messages${after ? `?after=${encodeURIComponent(after)}` : ''}`),
  liveSend: (id, clientMsgId, body) => api(`/v1/live/sessions/${id}/messages`, { method: 'POST', body: { clientMsgId, body } }),
  matchAnswers: () => api('/v1/me/match-answers'),
  saveMatchAnswers: async (b) => void (await api('/v1/me/match-answers', { method: 'PUT', body: b })),
  savePrivateAnswers: async (answers) => void (await api('/v1/me/private-answers', { method: 'PUT', body: { consentVersion: PRIVATE_ANSWERS_CONSENT_VERSION, answers } })),
  deletePrivateAnswers: async () => void (await api('/v1/me/private-answers', { method: 'DELETE' })),
  saveReligion: async (religion) => void (await api('/v1/me/religion', { method: 'PUT', body: { consentVersion: RELIGION_CONSENT_VERSION, religion } })),
  deleteReligion: async () => void (await api('/v1/me/religion', { method: 'DELETE' })),
};

export { API_URL };
