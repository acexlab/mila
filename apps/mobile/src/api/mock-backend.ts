/* Offline sample data (EXPO_PUBLIC_MOCK=1) so screens can be built without the API.
   Mirrors the prototype's people and flows. The server stays the authority in real mode. */
import { affinity, ageFromBirthDate, APP_CONFIG_DEFAULTS, applyPlan, commonGround, icebreakers, LEGAL_DOCS, LEGAL_VERSIONS, lockedFilter, MIN_MATCH_ANSWERS, PlanLabel, SELFIE_POSE_IDS, type Answers, type MatchProfile, type MeDto, type MessageDto, type Plan, type PlanFilters } from '@mila/shared';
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

type P = { id: keyof typeof MOCK_PHOTOS; name: string; age: number; city: string; intent: Card['intent']; tags: string[]; prompts: [string, string][]; answers: Record<string, string> };
const PEOPLE: P[] = [
  { id: 'anjali', name: 'Anjali', age: 26, city: 'Kochi', intent: 'long_term', tags: ['Carnatic music', 'Trekking', 'Cinema'], prompts: [['A perfect Sunday', 'Filter coffee, Fort Kochi walks, and a book I keep pretending to finish.'], ['I get way too excited about', 'Old film songs nobody else remembers.']],
    answers: { sunday: 'drive', recharge: 'one', texting: 'daily', care: 'remember time', after_fight: 'talk', family: 'serious', beginning: 'friends', laugh: 'dry', language: 'manglish', late_talk: 'childhood', payday: 'trip', future: 'kerala', first_plan: 'chai', cinema: 'classics', music: 'old', outdoors: 'summit' } },
  { id: 'rahul', name: 'Rahul', age: 29, city: 'Thrissur', intent: 'long_term', tags: ['Football', 'Cooking', 'Music'], prompts: [['My most unpopular opinion', 'Puttu is better at dinner than at breakfast.'], ['We will get along if', 'You have a strong opinion on the best biryani in town.']],
    answers: { sunday: 'family', recharge: 'crowd', texting: 'call', care: 'food', after_fight: 'joke', family: 'early', beginning: 'dates', laugh: 'dialogues', language: 'malayalam', late_talk: 'plans', payday: 'treat', future: 'kerala', first_plan: 'eat', music: 'old', food: 'thattukada', sport: 'flex' } },
  { id: 'divya', name: 'Divya', age: 25, city: 'Kochi', intent: 'figuring_it_out', tags: ['Dance', 'Street food', 'Travel'], prompts: [['Typical Sunday', 'Thattukada hopping with friends till midnight.'], ['Green flag', "You text back, even if it's just a meme."]],
    answers: { sunday: 'friends', recharge: 'crowd', texting: 'all_day', care: 'words food', after_fight: 'joke', family: 'decided', beginning: 'instant', laugh: 'silly', language: 'manglish', late_talk: 'nothing', payday: 'want', future: 'india', first_plan: 'eat', music: 'loud', food: 'thattukada', outdoors: 'go' } },
  { id: 'arjun', name: 'Arjun', age: 27, city: 'Kochi', intent: 'long_term', tags: ['Photography', 'Trekking', 'Board games'], prompts: [['Two truths and a lie', 'I ran a marathon, I can cook appam, I have never seen snow.'], ['Best travel story', 'Got lost in Munnar and found the best chai of my life.']],
    answers: { sunday: 'drive', recharge: 'few', texting: 'when_needed', care: 'help', after_fight: 'space', family: 'serious', beginning: 'friends', laugh: 'dry', language: 'english', late_talk: 'ideas', payday: 'trip', future: 'abroad', first_plan: 'do', outdoors: 'go', mind: 'game' } },
  { id: 'kiran', name: 'Kiran', age: 28, city: 'Thiruvananthapuram', intent: 'long_term', tags: ['Cinema', 'Cricket', 'Street food'], prompts: [['I geek out on', 'Every Lijo Jose Pellissery film, frame by frame.'], ['Dating me is like', 'A Kochi Metro ride. Smooth, on time, slightly air-conditioned.']],
    answers: { sunday: 'home', recharge: 'one', texting: 'when_needed', care: 'time', after_fight: 'talk', family: 'serious', beginning: 'dates', laugh: 'dialogues', language: 'malayalam', late_talk: 'ideas', payday: 'save', future: 'kerala', first_plan: 'chai', cinema: 'new_wave', food: 'dosa', sport: 'analyst' } },
  { id: 'meera', name: 'Meera', age: 24, city: 'Kozhikode', intent: 'figuring_it_out', tags: ['Poetry', 'Music', 'Street food'], prompts: [['The way to win me over', 'Send me a song and tell me why it reminds you of me.'], ['Currently learning', 'Kalaripayattu, badly.']],
    answers: { sunday: 'project', recharge: 'alone', texting: 'daily', care: 'words remember', after_fight: 'space', family: 'decided', beginning: 'friends', laugh: 'stories', language: 'english', late_talk: 'plans', payday: 'save', future: 'abroad', first_plan: 'do', music: 'indie', food: 'sweet', mind: 'book' } },
];
/** Two people without the badge, so the demo shows both. */
const UNVERIFIED = new Set(['meera', 'rahul']);
const now = () => new Date().toISOString();
const CITIES = ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur'];
const PROMPTS = ['A perfect Sunday', 'I get way too excited about', 'My most unpopular opinion', 'Green flag'];
/** A UUID made from the name's letters, so no two people share one. */
const uid = (p: string) => `00000000-0000-7000-8000-${[...p].map((ch) => ch.charCodeAt(0).toString(16)).join('').padEnd(12, '0').slice(0, 12)}`;
const person = (id: string) => PEOPLE.find((p) => uid(p.id) === id || p.id === id)!;
const profileOf = (p: P): MatchProfile => ({ answers: Object.fromEntries(Object.entries(p.answers).map(([k, v]) => [k, v.split(' ')])), priorities: [] });
const isWoman = (p: P) => ['anjali', 'divya', 'meera'].includes(p.id);
/** Welcome sets this: Create Account walks through the whole sign-up, Sign In opens a finished account. */
export const demo = { signUp: false };
const DEMO_ANSWERS: Answers = { sunday: ['drive'], recharge: ['few'], care: ['food', 'remember'], laugh: ['dialogues'], language: ['manglish'], future: ['kerala'], late_talk: ['nothing'], outdoors: ['go'], cinema: ['classics'] };
const EVERYONE: PlanFilters = { cityIds: [], intents: [], interestIds: [], verifiedOnly: false, religions: [], sameAnswers: [] };
const nikhil = () => ({
  profile: { firstName: 'Nikhil', age: 27, gender: 'man', intent: 'long_term', cityId: 1, city: 'Kochi', bio: null, completedAt: now() } as MeDto['profile'],
  prompts: [{ promptId: 1, question: 'A perfect Sunday', answer: 'Beach at Varkala, then arguing about where to eat.' }] as MeDto['prompts'],
  interests: MY_INTERESTS,
  preferences: { showGenders: ['man', 'woman', 'non_binary'], ageMin: 22, ageMax: 30, ...EVERYONE } as Omit<NonNullable<MeDto['preferences']>, 'paused'> | null,
  ageCheck: 'passed' as MeDto['ageCheck'], consents: true, answers: DEMO_ANSWERS, priorities: ['laugh'], privateAnswers: null as Answers | null, religion: null as string | null,
});
const nobody = (): typeof mine => ({
  profile: { firstName: null, age: null, gender: null, intent: null, cityId: null, city: null, bio: null, completedAt: null },
  prompts: [], interests: [], preferences: null, ageCheck: 'none', consents: false, answers: {}, priorities: [], privateAnswers: null, religion: null,
});
let mine = nikhil();
const myMatch = (): MatchProfile => ({ answers: mine.answers, priorities: mine.priorities });
const shared = (p: P) => ({ commonGround: commonGround(myMatch(), profileOf(p)), icebreakers: icebreakers(myMatch(), profileOf(p)) });
const sharedTags = (p: P) => p.tags.filter((t) => mine.interests.some((m) => m.label === t));
/** Made up, so the religion filter has something to find. */
const religionOf = (p: P) => ['hindu', 'christian', 'muslim', 'none'][PEOPLE.indexOf(p) % 4]!;
/** The same rules as the server, one way only: the people in the demo have no filters. */
const passes = (p: P) => {
  const pr = mine.preferences;
  if (!pr) return true;
  const f = applyPlan(pr, state.plan);
  return pr.showGenders.includes(isWoman(p) ? 'woman' : 'man') && p.age >= pr.ageMin && p.age <= pr.ageMax
    && (!f.cityIds.length || f.cityIds.includes(CITIES.indexOf(p.city) + 1))
    && (!f.intents.length || f.intents.includes(p.intent))
    && (!f.interestIds.length || p.tags.some((t) => f.interestIds.includes(byLabel(t).id)))
    && (!f.verifiedOnly || !UNVERIFIED.has(p.id))
    && (!f.religions.length || f.religions.includes(religionOf(p)))
    && f.sameAnswers.every((q) => !mine.answers[q] || mine.answers[q].some((o) => p.answers[q]?.split(' ').includes(o)));
};
/** Best fit first, like the server. */
const ranked = (ids: string[]) =>
  ids.map(person)
    .filter(passes)
    .sort((a, b) => affinity(myMatch(), profileOf(b)) - affinity(myMatch(), profileOf(a)));
const missing = () => {
  const m: string[] = [];
  if (mine.ageCheck !== 'passed') m.push('age_check');
  if (!mine.profile.firstName || !mine.prompts.length || !mine.interests.length) m.push('interests');
  if (!mine.preferences || !mine.profile.cityId) m.push('preferences');
  if (!mine.profile.completedAt && Object.keys(mine.answers).length < MIN_MATCH_ANSWERS) m.push('questions');
  if (!mine.consents) m.push('consents');
  return m;
};
const toCard = (p: P): Card => ({
  userId: uid(p.id), firstName: p.name, age: p.age, city: p.city, intent: p.intent, verified: !UNVERIFIED.has(p.id),
  photos: [{ id: `${p.id}-1`, url: MOCK_PHOTOS[p.id] }],
  prompts: p.prompts.map(([question, answer], i) => ({ promptId: i + 1, question, answer })),
  interests: p.tags.map(byLabel),
  sharedInterestIds: sharedTags(p).map((t) => byLabel(t).id),
  commonGround: shared(p).commonGround,
});
/** A copy, like a fresh API response. Returning the live object would hide changes from React Query. */
const snapshot = (s: LiveSession & { lines: ChatLine[] }): LiveSession => {
  const { lines: _lines, ...rest } = s;
  return { ...rest, partner: { ...s.partner } };
};
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let seq = 0;
const id = () => `mock-${Date.now()}-${seq++}`;

const state = {
  plan: 'free' as Plan, swipesUsed: 0, audioUsed: 0, chatsUsed: 0, paused: false, feed: PEOPLE.map((p) => p.id) as string[], lastSwipe: null as string | null, firstPick: null as string | null,
  photos: [] as MeDto['photos'],
  photoCheck: 'none' as MeDto['photoCheck']['status'], checkSentAt: 0,
  matches: [] as (Match & { msgs: MessageDto[] })[],
  queue: null as null | { mode: Mode; joinedAt: number; with: string },
  session: null as null | (LiveSession & { lines: ChatLine[] }),
};
state.matches.push({
  matchId: 'm-arjun', source: 'audio', createdAt: now(), unread: 1, commonGround: [], icebreakers: [],
  partner: { userId: uid('arjun'), firstName: 'Arjun', age: 27, photoUrl: MOCK_PHOTOS.arjun },
  lastMessage: { body: 'Haha, the appam part was true.', fromMe: false, at: now() },
  msgs: [
    { id: '1', clientMsgId: '1', fromMe: false, body: 'That was a fun minute!', status: 'read', createdAt: now() },
    { id: '2', clientMsgId: '2', fromMe: true, body: 'Agreed. You really ran a marathon?', status: 'read', createdAt: now() },
    { id: '3', clientMsgId: '3', fromMe: false, body: 'Haha, the appam part was true.', status: 'delivered', createdAt: now() },
  ],
});

const CALLS: Record<Plan, number> = { free: APP_CONFIG_DEFAULTS.audio_per_day, premium: APP_CONFIG_DEFAULTS.audio_per_day_premium, super_premium: APP_CONFIG_DEFAULTS.audio_per_day_super };
function limits() {
  const t = new Date();
  t.setHours(24, 0, 0, 0);
  return { swipes: { used: state.swipesUsed, limit: 20 }, audio: { used: state.audioUsed, limit: CALLS[state.plan] }, chats: { used: state.chatsUsed, limit: 10 }, resetsAt: t.toISOString() };
}
function addMatch(pid: string, source: 'swipe' | 'audio' | 'chat') {
  const p = person(pid);
  const matchId = `m-${p.id}`;
  if (!state.matches.find((m) => m.matchId === matchId)) {
    state.matches.unshift({ matchId, source, createdAt: now(), unread: 0, partner: { userId: uid(p.id), firstName: p.name, age: p.age, photoUrl: MOCK_PHOTOS[p.id] }, lastMessage: null, msgs: [], ...shared(p) });
  }
  return matchId;
}

/** Someone who fits and isn't a match yet: the best for a call, the next best for a chat. */
const livePartner = (mode: Mode) => {
  const people = ranked(PEOPLE.map((p) => p.id).filter((p) => !state.matches.some((m) => m.matchId === `m-${p}`)));
  return (people[mode === 'audio' ? 0 : 1] ?? people[0] ?? PEOPLE[0]!).id;
};

export const mockBackend: Backend = {
  async startOtp() {
    await wait(300);
    return { devCode: '482913' };
  },
  async verifyOtp() {
    await wait(300);
    if (demo.signUp) {
      mine = nobody();
      state.feed = PEOPLE.map((p) => p.id);
      Object.assign(state, { swipesUsed: 0, audioUsed: 0, chatsUsed: 0, paused: false, photos: [], photoCheck: 'none', matches: [], lastSwipe: null, firstPick: null });
    }
    return { accessToken: 'mock', refreshToken: 'mock', accessExpiresAt: now(), isNewUser: demo.signUp };
  },
  /** EXPO_PUBLIC_MOCK_AUTOLOGIN=1 skips sign-in, for UI previews. */
  restore: async () => process.env.EXPO_PUBLIC_MOCK_AUTOLOGIN === '1',
  logout: async () => undefined,
  async me(): Promise<MeDto> {
    if (state.photoCheck === 'in_review' && Date.now() - state.checkSentAt > 6000) state.photoCheck = 'verified';
    return {
      userId: 'me', phone: '+919847012345', status: 'active', role: 'user', ageCheck: mine.ageCheck, profile: { ...mine.profile },
      photos: state.photos, photoCheck: { enabled: true, status: state.photoCheck, reason: null }, prompts: mine.prompts, interests: mine.interests, preferences: mine.preferences && { ...mine.preferences, paused: state.paused },
      plan: { current: state.plan, endsAt: null, superEndsAt: null, callsPerDay: CALLS },
      consentsCurrent: mine.consents, missing: missing(), notice: null, limits: limits(),
    };
  },
  catalog: async () => ({
    cities: CITIES.map((name, i) => ({ id: i + 1, name })),
    prompts: PROMPTS.map((text, i) => ({ id: i + 1, text })),
    interests: INTERESTS,
  }),
  legal: async () => ({ versions: LEGAL_VERSIONS, contact: null, texts: LEGAL_DOCS }),
  async ageCheck(birthDate) {
    await wait(500);
    const age = ageFromBirthDate(birthDate);
    if (age < 18) throw new ApiError(403, 'NOT_ELIGIBLE', 'MILA is only for adults 18 and over', false, 'mock', 'UNDERAGE');
    mine.profile.age = age;
    mine.ageCheck = 'passed';
  },
  async saveProfile(p) {
    await wait(150);
    mine.profile = { ...mine.profile, ...p, city: p.cityId ? CITIES[p.cityId - 1]! : mine.profile.city };
  },
  async savePrompts(ps) {
    await wait(150);
    mine.prompts = ps.map((p) => ({ ...p, question: PROMPTS[p.promptId - 1]! }));
  },
  async saveInterests(ids) {
    await wait(150);
    mine.interests = ids.map((i) => INTERESTS.find((x) => x.id === i)!);
  },
  tryPlan: (plan) => void (state.plan = plan),
  async savePreferences(p) {
    await wait(150);
    const locked = lockedFilter(p, state.plan);
    if (locked) throw new ApiError(403, 'NOT_ELIGIBLE', `This filter comes with ${PlanLabel[locked.plan]}`, false, 'mock', 'PLAN_REQUIRED');
    mine.preferences = { showGenders: ['man', 'woman', 'non_binary'], ageMin: 18, ageMax: 99, ...EVERYONE, ...mine.preferences, ...p };
  },
  async acceptConsents() {
    await wait(150);
    mine.consents = true;
    mine.profile.completedAt ??= now();
  },
  async uploadPhoto(uri, position) {
    await wait(400);
    state.photos = [...state.photos.filter((p) => p.position !== position), { id: id(), position, state: 'approved' as const, url: uri, thumbUrl: uri }];
    if (state.photoCheck === 'verified') state.photoCheck = 'photos_changed'; // like the server
  },
  async startPhotoCheck() {
    await wait(250);
    return { pose: SELFIE_POSE_IDS[Math.floor(Math.random() * SELFIE_POSE_IDS.length)]!, uploadUrl: '', headers: {}, expiresAt: new Date(Date.now() + 600_000).toISOString() };
  },
  /** The demo never sends the selfie anywhere. */
  async sendSelfie() {
    await wait(600);
    Object.assign(state, { photoCheck: 'in_review', checkSentAt: Date.now() });
  },
  async deletePhotoCheck() {
    await wait(150);
    state.photoCheck = 'none';
  },
  async candidates() {
    await wait(250);
    const people = ranked(state.feed);
    state.firstPick ??= people[0]?.id ?? null;
    return { profiles: people.map(toCard), nextCursor: null, limits: limits() };
  },
  async swipe(targetId, action) {
    await wait(120);
    if (state.swipesUsed >= 20) throw new ApiError(429, 'QUOTA_EXCEEDED', "That's today's swipes. New people at midnight.", false, 'mock');
    state.swipesUsed++;
    const p = person(targetId);
    state.feed = state.feed.filter((x) => x !== p.id);
    state.lastSwipe = p.id;
    const matched = action === 'like' && p.id === state.firstPick;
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
    if (mode === 'audio' && state.audioUsed >= CALLS[state.plan]) throw new ApiError(429, 'QUOTA_EXCEEDED', "You've used today's sessions. More at midnight.", false, 'mock');
    state.queue = { mode, joinedAt: Date.now(), with: livePartner(mode) };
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
        partner: { firstName: p.name, age: p.age, city: p.city, blurredPhotoUrl: MOCK_PHOTOS[p.id], sharedInterests: sharedTags(p), ...shared(p) },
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
      state.queue = { mode, joinedAt: Date.now() - 10_000, with: livePartner(mode) };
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
  matchAnswers: async () => ({ answers: { ...mine.answers }, priorities: [...mine.priorities], privateAnswers: mine.privateAnswers, religion: mine.religion }),
  async saveMatchAnswers(b) {
    await wait(150);
    mine.answers = Object.fromEntries(b.answers.map((a) => [a.questionId, a.optionIds]));
    mine.priorities = b.priorities;
  },
  async savePrivateAnswers(answers) {
    await wait(150);
    mine.privateAnswers = Object.fromEntries(answers.map((a) => [a.questionId, a.optionIds]));
  },
  async deletePrivateAnswers() {
    await wait(150);
    mine.privateAnswers = null;
  },
  async saveReligion(religion) {
    await wait(150);
    mine.religion = religion;
  },
  async deleteReligion() {
    await wait(150);
    mine.religion = null;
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
