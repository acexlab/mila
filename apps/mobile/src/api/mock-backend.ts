/* Offline sample data (EXPO_PUBLIC_MOCK=1) so screens can be built without the API.
   Mirrors the prototype's people and flows. The server stays the authority in real mode. */
import { LEGAL_DOCS, LEGAL_VERSIONS, type MeDto, type MessageDto } from '@mila/shared';
import type { Backend, Card, ChatLine, LiveCurrent, LiveSession, Match, Mode } from './types';
import { ApiError } from './errors';

export const MOCK_PHOTOS = {
  anjali: require('../../assets/mock/anjali.jpg'),
  rahul: require('../../assets/mock/rahul.jpg'),
  divya: require('../../assets/mock/divya.jpg'),
  arjun: require('../../assets/mock/arjun.jpg'),
  kiran: require('../../assets/mock/kiran.jpg'),
  meera: require('../../assets/mock/meera.jpg'),
  hero: require('../../assets/mock/hero.jpg'),
} as const;

const I = (id: number, label: string) => ({ id, slug: label.toLowerCase().replace(/ /g, '-'), label });
const INTERESTS = ['Music', 'Trekking', 'Cinema', 'Cooking', 'Football', 'Street food', 'Travel', 'Photography', 'Poetry', 'Carnatic music', 'Dance', 'Board games', 'Cricket'].map((l, i) => I(i + 1, l));
const byLabel = (l: string) => INTERESTS.find((x) => x.label === l)!;
const MY_INTERESTS = ['Trekking', 'Cinema', 'Music', 'Street food', 'Photography'].map(byLabel);

type P = { id: keyof typeof MOCK_PHOTOS; name: string; age: number; city: string; intent: Card['intent']; tags: string[]; prompts: [string, string][] };
const PEOPLE: P[] = [
  { id: 'anjali', name: 'Anjali', age: 26, city: 'Kochi', intent: 'long_term', tags: ['Carnatic music', 'Trekking', 'Cinema'], prompts: [['A perfect Sunday', 'Filter coffee, Fort Kochi walks, and a book I keep pretending to finish.'], ['I get way too excited about', 'Old film songs nobody else remembers.']] },
  { id: 'rahul', name: 'Rahul', age: 29, city: 'Thrissur', intent: 'long_term', tags: ['Football', 'Cooking', 'Music'], prompts: [['My most unpopular opinion', 'Puttu is better at dinner than at breakfast.'], ['We will get along if', 'You have a strong opinion on the best biryani in town.']] },
  { id: 'divya', name: 'Divya', age: 25, city: 'Kochi', intent: 'figuring_it_out', tags: ['Dance', 'Street food', 'Travel'], prompts: [['Typical Sunday', 'Thattukada hopping with friends till midnight.'], ['Green flag', "You text back, even if it's just a meme."]] },
  { id: 'arjun', name: 'Arjun', age: 27, city: 'Kochi', intent: 'long_term', tags: ['Photography', 'Trekking', 'Board games'], prompts: [['Two truths and a lie', 'I ran a marathon, I can cook appam, I have never seen snow.'], ['Best travel story', 'Got lost in Munnar and found the best chai of my life.']] },
  { id: 'kiran', name: 'Kiran', age: 28, city: 'Thiruvananthapuram', intent: 'long_term', tags: ['Cinema', 'Cricket', 'Street food'], prompts: [['I geek out on', 'Every Lijo Jose Pellissery film, frame by frame.'], ['Dating me is like', 'A Kochi Metro ride. Smooth, on time, slightly air-conditioned.']] },
  { id: 'meera', name: 'Meera', age: 24, city: 'Kozhikode', intent: 'figuring_it_out', tags: ['Poetry', 'Music', 'Street food'], prompts: [['The way to win me over', 'Send me a song and tell me why it reminds you of me.'], ['Currently learning', 'Kalaripayattu, badly.']] },
];
const uid = (p: string) => `00000000-0000-7000-8000-${p.padEnd(12, '0').slice(0, 12).replace(/[^0-9a-f]/g, 'a')}`;
const toCard = (p: P): Card => ({
  userId: uid(p.id), firstName: p.name, age: p.age, city: p.city, intent: p.intent, verified: true,
  photos: [{ id: `${p.id}-1`, url: MOCK_PHOTOS[p.id] }],
  prompts: p.prompts.map(([question, answer], i) => ({ promptId: i + 1, question, answer })),
  interests: p.tags.map(byLabel),
  sharedInterestIds: p.tags.filter((t) => MY_INTERESTS.some((m) => m.label === t)).map((t) => byLabel(t).id),
});
/** A copy, like a fresh API response. Returning the live object would hide changes from React Query. */
const snapshot = (s: LiveSession & { lines: ChatLine[] }): LiveSession => {
  const { lines: _lines, ...rest } = s;
  return { ...rest, partner: { ...s.partner } };
};
const person = (id: string) => PEOPLE.find((p) => uid(p.id) === id || p.id === id)!;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
let seq = 0;
const id = () => `mock-${Date.now()}-${seq++}`;

const state = {
  swipesUsed: 0, audioUsed: 0, chatsUsed: 0, paused: false, feed: PEOPLE.map((p) => p.id) as string[], lastSwipe: null as string | null,
  photos: [] as MeDto['photos'],
  matches: [] as (Match & { msgs: MessageDto[] })[],
  queue: null as null | { mode: Mode; joinedAt: number; with: string },
  session: null as null | (LiveSession & { lines: ChatLine[] }),
};
state.matches.push({
  matchId: 'm-arjun', source: 'audio', createdAt: now(), unread: 1,
  partner: { userId: uid('arjun'), firstName: 'Arjun', age: 27, photoUrl: MOCK_PHOTOS.arjun },
  lastMessage: { body: 'Haha, the appam part was true.', fromMe: false, at: now() },
  msgs: [
    { id: '1', clientMsgId: '1', fromMe: false, body: 'That was a fun minute!', status: 'read', createdAt: now() },
    { id: '2', clientMsgId: '2', fromMe: true, body: 'Agreed. You really ran a marathon?', status: 'read', createdAt: now() },
    { id: '3', clientMsgId: '3', fromMe: false, body: 'Haha, the appam part was true.', status: 'delivered', createdAt: now() },
  ],
});

function limits() {
  const t = new Date();
  t.setHours(24, 0, 0, 0);
  return { swipes: { used: state.swipesUsed, limit: 20 }, audio: { used: state.audioUsed, limit: 5 }, chats: { used: state.chatsUsed, limit: 10 }, resetsAt: t.toISOString() };
}
function addMatch(pid: string, source: 'swipe' | 'audio' | 'chat') {
  const p = person(pid);
  const matchId = `m-${p.id}`;
  if (!state.matches.find((m) => m.matchId === matchId)) {
    state.matches.unshift({ matchId, source, createdAt: now(), unread: 0, partner: { userId: uid(p.id), firstName: p.name, age: p.age, photoUrl: MOCK_PHOTOS[p.id] }, lastMessage: null, msgs: [] });
  }
  return matchId;
}

export const mockBackend: Backend = {
  async startOtp() {
    await wait(300);
    return { devCode: '482913' };
  },
  async verifyOtp() {
    await wait(300);
    return { accessToken: 'mock', refreshToken: 'mock', accessExpiresAt: now(), isNewUser: false };
  },
  /** EXPO_PUBLIC_MOCK_AUTOLOGIN=1 skips sign-in, for UI previews. */
  restore: async () => process.env.EXPO_PUBLIC_MOCK_AUTOLOGIN === '1',
  logout: async () => undefined,
  async me(): Promise<MeDto> {
    return {
      userId: 'me', phone: '+919847012345', status: 'active', role: 'user', ageCheck: 'passed',
      profile: { firstName: 'Nikhil', age: 27, gender: 'man', intent: 'long_term', cityId: 1, city: 'Kochi', bio: null, completedAt: now() },
      photos: state.photos, prompts: [{ promptId: 1, question: 'A perfect Sunday', answer: 'Beach at Varkala, then arguing about where to eat.' }],
      interests: MY_INTERESTS, preferences: { showGenders: ['woman'], ageMin: 22, ageMax: 30, intents: ['long_term'], cityIds: [1], paused: state.paused },
      consentsCurrent: true, missing: [], notice: null, limits: limits(),
    };
  },
  catalog: async () => ({
    cities: ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur'].map((name, i) => ({ id: i + 1, name })),
    prompts: ['A perfect Sunday', 'I get way too excited about', 'My most unpopular opinion', 'Green flag'].map((text, i) => ({ id: i + 1, text })),
    interests: INTERESTS,
  }),
  legal: async () => ({ versions: LEGAL_VERSIONS, contact: null, texts: LEGAL_DOCS }),
  ageCheck: async () => wait(500),
  saveProfile: async () => wait(150),
  savePrompts: async () => wait(150),
  saveInterests: async () => wait(150),
  savePreferences: async () => wait(150),
  acceptConsents: async () => wait(150),
  async uploadPhoto(uri, position) {
    await wait(400);
    state.photos = [...state.photos.filter((p) => p.position !== position), { id: id(), position, state: 'approved' as const, url: uri, thumbUrl: uri }];
  },
  async candidates() {
    await wait(250);
    return { profiles: state.feed.map((p) => toCard(person(p))), nextCursor: null, limits: limits() };
  },
  async swipe(targetId, action) {
    await wait(120);
    if (state.swipesUsed >= 20) throw new ApiError(429, 'QUOTA_EXCEEDED', "That's today's swipes. New people at midnight.", false, 'mock');
    state.swipesUsed++;
    const p = person(targetId);
    state.feed = state.feed.filter((x) => x !== p.id);
    state.lastSwipe = p.id;
    const matched = action === 'like' && p.id === 'rahul';
    return { matched, matchId: matched ? addMatch(p.id, 'swipe') : null, remaining: 20 - state.swipesUsed };
  },
  async undo() {
    if (!state.lastSwipe) throw new ApiError(409, 'CONFLICT', 'Nothing to undo', false, 'mock');
    state.feed.unshift(state.lastSwipe);
    const t = state.lastSwipe;
    state.lastSwipe = null;
    return { undoneTargetId: uid(t) };
  },
  matches: async () => state.matches.map(({ msgs: _m, ...m }) => m),
  messages: async (mid) => [...(state.matches.find((m) => m.matchId === mid)?.msgs ?? [])],
  async send(mid, clientMsgId, body) {
    const m = state.matches.find((x) => x.matchId === mid)!;
    const msg: MessageDto = { id: id(), clientMsgId, fromMe: true, body, status: 'sent', createdAt: now() };
    m.msgs.push(msg);
    m.lastMessage = { body, fromMe: true, at: msg.createdAt };
    setTimeout(() => {
      const r: MessageDto = { id: id(), clientMsgId: id(), fromMe: false, body: 'Haha, tell me more 😄', status: 'delivered', createdAt: now() };
      m.msgs.push(r);
      m.lastMessage = { body: r.body, fromMe: false, at: r.createdAt };
    }, 1800);
    return msg;
  },
  markRead: async (mid) => {
    const m = state.matches.find((x) => x.matchId === mid);
    if (m) m.unread = 0;
  },
  block: async () => wait(200),
  report: async () => {
    if (state.session) state.session = null;
    await wait(200);
  },
  setPaused: async (p) => void (state.paused = p),
  deleteAccount: async () => wait(300),
  grievance: async () => wait(300),
  grievances: async () => [],
  appeal: async () => wait(300),
  async liveJoin(mode) {
    await wait(200);
    state.queue = { mode, joinedAt: Date.now(), with: mode === 'audio' ? 'meera' : 'divya' };
  },
  liveLeaveQueue: async () => void (state.queue = null),
  liveHeartbeat: async () => undefined,
  async liveCurrent(): Promise<LiveCurrent> {
    const q = state.queue;
    if (q && Date.now() - q.joinedAt > 2900) {
      const p = person(q.with);
      const seconds = q.mode === 'audio' ? 60 : 300;
      if (q.mode === 'audio') state.audioUsed++;
      else state.chatsUsed++;
      state.session = {
        sessionId: `s-${Date.now()}`, mode: q.mode, state: 'active', endsAt: new Date(Date.now() + seconds * 1000 + 1500).toISOString(),
        partner: { firstName: p.name, age: p.age, city: p.city, blurredPhotoUrl: MOCK_PHOTOS[p.id], sharedInterests: p.tags.filter((t) => MY_INTERESTS.some((m) => m.label === t)) },
        myDecision: null, matchId: null, endReason: null, decisionDeadline: null, iLiked: false, lines: [],
      };
      state.queue = null;
    }
    if (state.queue) return { state: 'queued', mode: state.queue.mode, joinedAt: new Date(state.queue.joinedAt).toISOString() };
    if (state.session) {
      const s = state.session;
      if (s.state === 'active' && s.endsAt && Date.parse(s.endsAt) < Date.now()) {
        s.state = 'ended';
        s.endReason = 'completed';
        s.decisionDeadline = new Date(Date.now() + 120_000).toISOString();
      }
      return { state: s.state === 'active' ? 'session' : 'ended', session: snapshot(s) };
    }
    return { state: 'idle' };
  },
  async liveSession(sid) {
    // UI previews: /live/call/demo-audio and /live/rchat/demo-chat open a session directly.
    if (!state.session && !state.queue && sid.startsWith('demo-')) {
      const mode: Mode = sid === 'demo-audio' ? 'audio' : 'chat';
      state.queue = { mode, joinedAt: Date.now() - 10_000, with: mode === 'audio' ? 'meera' : 'divya' };
    }
    await this.liveCurrent();
    if (!state.session) throw new ApiError(404, 'NOT_FOUND', 'Session not found', false, 'mock');
    return snapshot(state.session);
  },
  async liveLeave() {
    if (state.session) {
      state.session.state = 'ended';
      state.session.endReason = 'ended'; // like the server: only a finished session opens the decision
    }
  },
  /** Demo mode has no audio server: the call screen shows a simulated waveform instead. */
  liveAudioToken: async () => null,
  async liveSkip() {
    state.session = null;
  },
  async liveLike() {
    const s = state.session!;
    s.iLiked = true;
    await wait(900);
    const p = PEOPLE.find((x) => x.name === s.partner.firstName)!;
    s.matchId = addMatch(p.id, 'chat');
    s.revealedPhotoUrl = MOCK_PHOTOS[p.id];
    s.state = 'decided';
    return { matched: true, matchId: s.matchId };
  },
  // Demo mode holds no data, so there is nothing to download.
  async requestExport() {
    throw new ApiError(404, 'NOT_FOUND', "The demo doesn't store any data about you.", false, 'mock');
  },
  async exportStatus() {
    return { status: 'none', downloadUrl: null, expiresAt: null };
  },
  async liveDecide(_id, decision) {
    const s = state.session!;
    s.myDecision = decision;
    await wait(1200);
    if (decision === 'continue') {
      const p = PEOPLE.find((x) => x.name === s.partner.firstName)!;
      s.matchId = addMatch(p.id, s.mode);
      s.revealedPhotoUrl = MOCK_PHOTOS[p.id];
    }
    s.state = 'decided';
    return { matched: decision === 'continue', matchId: s.matchId };
  },
  async liveMessages(_id, after) {
    const lines = state.session?.lines ?? [];
    return after ? lines.filter((l) => l.createdAt > after) : [...lines];
  },
  async liveSend(_id, clientMsgId, body) {
    const s = state.session!;
    const line: ChatLine = { id: id(), clientMsgId, body, fromMe: true, createdAt: now() };
    s.lines.push(line);
    const replies = ['haha fair', 'ok but have you tried the beef fry at Thattukada near Marine Drive?', 'biryani, no contest 😄'];
    setTimeout(() => s.lines.push({ id: id(), clientMsgId: id(), body: replies[s.lines.length % replies.length]!, fromMe: false, createdAt: now() }), 1400);
    return line;
  },
};
