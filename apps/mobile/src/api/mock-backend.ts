/* Offline sample data (EXPO_PUBLIC_MOCK=1) so screens can be built without the API.
   Mirrors the prototype's people and flows. The server stays the authority in real mode. */
import { affinity, ageFromBirthDate, commonGround, icebreakers, LEGAL_DOCS, LEGAL_VERSIONS, MIN_MATCH_ANSWERS, SELFIE_POSE_IDS, type Answers, type MatchProfile, type MeDto, type MessageDto } from '@mila/shared';
import type { Backend, Card, ChatLine, LiveCurrent, LiveSession, Match, Mode } from './types';
import { ApiError } from './errors';

export const MOCK_PHOTOS = {
  anjali: require('../../assets/mock/anjali.jpg'),
  rahul: require('../../assets/mock/rahul.jpg'),
  divya: require('../../assets/mock/divya.jpg'),
  arjun: require('../../assets/mock/arjun.jpg'),
  kiran: require('../../assets/mock/kiran.jpg'),
  meera: require('../../assets/mock/meera.jpg'),
  aparna: require('../../assets/mock/drawn/aparna.jpg'),
  nimisha: require('../../assets/mock/drawn/nimisha.jpg'),
  gayathri: require('../../assets/mock/drawn/gayathri.jpg'),
  sneha: require('../../assets/mock/drawn/sneha.jpg'),
  fathima: require('../../assets/mock/drawn/fathima.jpg'),
  maria: require('../../assets/mock/drawn/maria.jpg'),
  devika: require('../../assets/mock/drawn/devika.jpg'),
  vishnu: require('../../assets/mock/drawn/vishnu.jpg'),
  akhil: require('../../assets/mock/drawn/akhil.jpg'),
  jithin: require('../../assets/mock/drawn/jithin.jpg'),
  faisal: require('../../assets/mock/drawn/faisal.jpg'),
  jose: require('../../assets/mock/drawn/jose.jpg'),
  adarsh: require('../../assets/mock/drawn/adarsh.jpg'),
  gokul: require('../../assets/mock/drawn/gokul.jpg'),
  hero: require('../../assets/mock/hero.jpg'),
} as const;

const I = (id: number, label: string) => ({ id, slug: label.toLowerCase().replace(/ /g, '-'), label });
const INTERESTS = ['Music', 'Trekking', 'Cinema', 'Cooking', 'Football', 'Street food', 'Travel', 'Photography', 'Poetry', 'Carnatic music', 'Dance', 'Board games', 'Cricket'].map((l, i) => I(i + 1, l));
const byLabel = (l: string) => INTERESTS.find((x) => x.label === l)!;
const MY_INTERESTS = ['Trekking', 'Cinema', 'Music', 'Street food', 'Photography'].map(byLabel);

type P = { id: keyof typeof MOCK_PHOTOS; name: string; age: number; city: string; intent: Card['intent']; tags: string[]; prompts: [string, string][]; answers: Record<string, string> };
export const PEOPLE: P[] = [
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
  // Portraits drawn by apps/api/prisma/portraits.ts, so these fourteen show nobody real.
  { id: 'aparna', name: 'Aparna', age: 27, city: 'Kochi', intent: 'long_term', tags: ['Cinema', 'Cooking', 'Travel'], prompts: [['A perfect Sunday', 'A matinee show, then trying to copy the biryani we had for lunch.'], ['Green flag', 'You are nice to the auto driver.']],
    answers: { sunday: 'friends', recharge: 'few', texting: 'daily', care: 'food help', after_fight: 'talk', family: 'serious', beginning: 'dates', laugh: 'stories', language: 'manglish', late_talk: 'plans', payday: 'treat', future: 'kerala', first_plan: 'eat', cinema: 'mass', outdoors: 'planned', food: 'cook' } },
  { id: 'nimisha', name: 'Nimisha', age: 25, city: 'Thrissur', intent: 'friendship_first', tags: ['Dance', 'Music', 'Street food'], prompts: [['I get way too excited about', 'Pooram season. I start counting days in January.'], ['My most unpopular opinion', 'Pineapple belongs in payasam.']],
    answers: { sunday: 'family', recharge: 'crowd', texting: 'all_day', care: 'time words', after_fight: 'joke', family: 'serious', beginning: 'friends', laugh: 'silly', language: 'malayalam', late_talk: 'childhood', payday: 'want', future: 'kerala', first_plan: 'group', music: 'loud', food: 'sweet' } },
  { id: 'gayathri', name: 'Gayathri', age: 29, city: 'Thiruvananthapuram', intent: 'long_term', tags: ['Carnatic music', 'Poetry', 'Photography'], prompts: [['A perfect Sunday', 'Kovalam at six in the morning, before anyone else is awake.'], ['Green flag', 'You can sit in silence without reaching for your phone.']],
    answers: { sunday: 'home', recharge: 'alone', texting: 'when_needed', care: 'remember words', after_fight: 'space', family: 'early', beginning: 'friends', laugh: 'dry', language: 'malayalam', late_talk: 'ideas', payday: 'save', future: 'kerala', first_plan: 'chai', music: 'classical', outdoors: 'slow', mind: 'book' } },
  { id: 'sneha', name: 'Sneha', age: 24, city: 'Kochi', intent: 'figuring_it_out', tags: ['Travel', 'Football', 'Photography'], prompts: [['My most unpopular opinion', 'The bus is the best way to see Kerala.'], ['I get way too excited about', 'ISL match days at Kaloor.']],
    answers: { sunday: 'drive', recharge: 'crowd', texting: 'daily', care: 'time help', after_fight: 'joke', family: 'decided', beginning: 'instant', laugh: 'silly', language: 'english', late_talk: 'nothing', payday: 'trip', future: 'abroad', first_plan: 'do', outdoors: 'go', sport: 'player' } },
  { id: 'fathima', name: 'Fathima', age: 26, city: 'Kozhikode', intent: 'long_term', tags: ['Cooking', 'Street food', 'Board games'], prompts: [['Green flag', 'You ask for seconds.'], ['A perfect Sunday', 'Halwa from SM Street and an evening at Beypore.']],
    answers: { sunday: 'family', recharge: 'few', texting: 'call', care: 'food time', after_fight: 'talk', family: 'early', beginning: 'dates', laugh: 'stories', language: 'malayalam', late_talk: 'childhood', payday: 'treat', future: 'india', first_plan: 'eat', food: 'cook', mind: 'game' } },
  { id: 'maria', name: 'Maria', age: 28, city: 'Kochi', intent: 'long_term', tags: ['Trekking', 'Music', 'Board games'], prompts: [['I get way too excited about', "Finding a trail that isn't on the map yet."], ['My most unpopular opinion', 'Monsoon is the best season for a trek.']],
    answers: { sunday: 'drive', recharge: 'one', texting: 'when_needed', care: 'help remember', after_fight: 'talk', family: 'serious', beginning: 'friends', laugh: 'dry', language: 'english', late_talk: 'ideas', payday: 'trip', future: 'india', first_plan: 'do', music: 'indie', outdoors: 'summit', mind: 'debate' } },
  { id: 'devika', name: 'Devika', age: 23, city: 'Thrissur', intent: 'figuring_it_out', tags: ['Cinema', 'Poetry', 'Cricket'], prompts: [['A perfect Sunday', 'Three films, one blanket, no plans.'], ['Green flag', 'You remember the small things I said once.']],
    answers: { sunday: 'home', recharge: 'alone', texting: 'all_day', care: 'remember words', after_fight: 'quiet', family: 'decided', beginning: 'friends', laugh: 'dialogues', language: 'manglish', late_talk: 'childhood', payday: 'want', future: 'undecided', first_plan: 'chai', cinema: 'world', sport: 'snacks', mind: 'book' } },
  { id: 'vishnu', name: 'Vishnu', age: 28, city: 'Kozhikode', intent: 'long_term', tags: ['Football', 'Street food', 'Music'], prompts: [['My most unpopular opinion', 'Kozhikode biryani, and I will not be taking questions.'], ['I get way too excited about', 'Sevens football under floodlights.']],
    answers: { sunday: 'friends', recharge: 'crowd', texting: 'all_day', care: 'time food', after_fight: 'joke', family: 'serious', beginning: 'instant', laugh: 'silly', language: 'manglish', late_talk: 'nothing', payday: 'want', future: 'kerala', first_plan: 'group', music: 'loud', food: 'thattukada', sport: 'player' } },
  { id: 'akhil', name: 'Akhil', age: 26, city: 'Kochi', intent: 'figuring_it_out', tags: ['Music', 'Cinema', 'Travel'], prompts: [['A perfect Sunday', 'Guitar, rain and nowhere to be.'], ['Green flag', 'You have a playlist for everything.']],
    answers: { sunday: 'home', recharge: 'alone', texting: 'daily', care: 'words remember', after_fight: 'space', family: 'decided', beginning: 'friends', laugh: 'stories', language: 'manglish', late_talk: 'childhood', payday: 'want', future: 'undecided', first_plan: 'chai', cinema: 'world', music: 'indie', outdoors: 'slow' } },
  { id: 'jithin', name: 'Jithin', age: 30, city: 'Thiruvananthapuram', intent: 'long_term', tags: ['Cooking', 'Travel', 'Board games'], prompts: [['I get way too excited about', 'A new knife and a whole karimeen.'], ['My most unpopular opinion', 'Recipes are only suggestions.']],
    answers: { sunday: 'project', recharge: 'few', texting: 'when_needed', care: 'food help', after_fight: 'talk', family: 'early', beginning: 'dates', laugh: 'dry', language: 'english', late_talk: 'plans', payday: 'treat', future: 'india', first_plan: 'eat', food: 'cook', outdoors: 'planned', mind: 'idea' } },
  { id: 'faisal', name: 'Faisal', age: 27, city: 'Kozhikode', intent: 'friendship_first', tags: ['Photography', 'Street food', 'Travel'], prompts: [['A perfect Sunday', 'Chasing the last light at Kappad beach.'], ['Green flag', 'You stop to look at the sky.']],
    answers: { sunday: 'drive', recharge: 'one', texting: 'daily', care: 'remember time', after_fight: 'quiet', family: 'serious', beginning: 'friends', laugh: 'stories', language: 'malayalam', late_talk: 'childhood', payday: 'trip', future: 'abroad', first_plan: 'chai', food: 'sweet', outdoors: 'slow' } },
  { id: 'jose', name: 'Jose', age: 29, city: 'Kochi', intent: 'long_term', tags: ['Cricket', 'Cooking', 'Cinema'], prompts: [['My most unpopular opinion', 'Beef fry tastes better the next day.'], ['A perfect Sunday', 'Family lunch that ends around dinner.']],
    answers: { sunday: 'friends', recharge: 'few', texting: 'all_day', care: 'food words', after_fight: 'talk', family: 'early', beginning: 'instant', laugh: 'silly', language: 'manglish', late_talk: 'nothing', payday: 'save', future: 'india', first_plan: 'eat', cinema: 'mass', food: 'cook', sport: 'snacks' } },
  { id: 'adarsh', name: 'Adarsh', age: 25, city: 'Thrissur', intent: 'figuring_it_out', tags: ['Trekking', 'Football', 'Photography'], prompts: [['I get way too excited about', 'Clouds below me instead of above.'], ['Green flag', 'You pack light and laugh when it rains.']],
    answers: { sunday: 'friends', recharge: 'crowd', texting: 'daily', care: 'time words', after_fight: 'joke', family: 'decided', beginning: 'instant', laugh: 'silly', language: 'manglish', late_talk: 'nothing', payday: 'want', future: 'india', first_plan: 'group', outdoors: 'summit', sport: 'player' } },
  { id: 'gokul', name: 'Gokul', age: 28, city: 'Kochi', intent: 'long_term', tags: ['Carnatic music', 'Poetry', 'Board games'], prompts: [['A perfect Sunday', 'A slow breakfast, a long book and a kacheri in the evening.'], ['My most unpopular opinion', 'Voice notes are better than texts.']],
    answers: { sunday: 'project', recharge: 'alone', texting: 'call', care: 'words time', after_fight: 'quiet', family: 'serious', beginning: 'friends', laugh: 'stories', language: 'malayalam', late_talk: 'ideas', payday: 'save', future: 'kerala', first_plan: 'chai', music: 'classical', mind: 'book' } },
];
/** A few people without the badge, so the demo shows both. */
const UNVERIFIED = new Set(['meera', 'rahul', 'sneha', 'devika', 'akhil', 'adarsh']);
/** People who already liked you: liking them back is a match. The first card of the day always is. */
const LIKES_YOU = new Set(['divya', 'kiran', 'gayathri', 'maria', 'fathima', 'vishnu', 'jithin', 'faisal']);
const now = () => new Date().toISOString();
const CITIES = ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur'];
const PROMPTS = ['A perfect Sunday', 'I get way too excited about', 'My most unpopular opinion', 'Green flag'];
/** A UUID made from the name's letters, so no two people share one. */
const uid = (p: string) => `00000000-0000-7000-8000-${[...p].map((ch) => ch.charCodeAt(0).toString(16)).join('').padEnd(12, '0').slice(0, 12)}`;
const person = (id: string) => PEOPLE.find((p) => uid(p.id) === id || p.id === id)!;
const profileOf = (p: P): MatchProfile => ({ answers: Object.fromEntries(Object.entries(p.answers).map(([k, v]) => [k, v.split(' ')])), priorities: [] });
const WOMEN = new Set(['anjali', 'divya', 'meera', 'aparna', 'nimisha', 'gayathri', 'sneha', 'fathima', 'maria', 'devika']);
const isWoman = (p: P) => WOMEN.has(p.id);
/** Welcome sets this: Create Account walks through the whole sign-up, Sign In opens a finished account. */
export const demo = { signUp: false };
const DEMO_ANSWERS: Answers = { sunday: ['drive'], recharge: ['few'], care: ['food', 'remember'], laugh: ['dialogues'], language: ['manglish'], future: ['kerala'], late_talk: ['nothing'], outdoors: ['go'], cinema: ['classics'] };
const nikhil = () => ({
  profile: { firstName: 'Nikhil', age: 27, gender: 'man', intent: 'long_term', cityId: 1, city: 'Kochi', bio: null, completedAt: now() } as MeDto['profile'],
  prompts: [{ promptId: 1, question: 'A perfect Sunday', answer: 'Beach at Varkala, then arguing about where to eat.' }] as MeDto['prompts'],
  interests: MY_INTERESTS,
  preferences: { showGenders: ['man', 'woman', 'non_binary'], ageMin: 22, ageMax: 30, intents: ['long_term'], cityIds: [1] } as Omit<NonNullable<MeDto['preferences']>, 'paused'> | null,
  ageCheck: 'passed' as MeDto['ageCheck'], consents: true, answers: DEMO_ANSWERS, priorities: ['laugh'], privateAnswers: null as Answers | null,
});
const nobody = (): typeof mine => ({
  profile: { firstName: null, age: null, gender: null, intent: null, cityId: null, city: null, bio: null, completedAt: null },
  prompts: [], interests: [], preferences: null, ageCheck: 'none', consents: false, answers: {}, priorities: [], privateAnswers: null,
});
let mine = nikhil();
const myMatch = (): MatchProfile => ({ answers: mine.answers, priorities: mine.priorities });
const shared = (p: P) => ({ commonGround: commonGround(myMatch(), profileOf(p)), icebreakers: icebreakers(myMatch(), profileOf(p)) });
const sharedTags = (p: P) => p.tags.filter((t) => mine.interests.some((m) => m.label === t));
/** Best fit first, like the server. */
const ranked = (ids: string[]) =>
  ids.map(person)
    .filter((p) => mine.preferences?.showGenders.includes(isWoman(p) ? 'woman' : 'man'))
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
  swipesUsed: 0, audioUsed: 0, chatsUsed: 0, paused: false, feed: PEOPLE.map((p) => p.id) as string[], lastSwipe: null as string | null, firstPick: null as string | null,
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

function limits() {
  const t = new Date();
  t.setHours(24, 0, 0, 0);
  return { swipes: { used: state.swipesUsed, limit: 20 }, audio: { used: state.audioUsed, limit: 5 }, chats: { used: state.chatsUsed, limit: 10 }, resetsAt: t.toISOString() };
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
  async savePreferences(p) {
    await wait(150);
    mine.preferences = { showGenders: ['man', 'woman', 'non_binary'], ageMin: 18, ageMax: 99, intents: [], cityIds: [], ...mine.preferences, ...p };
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
    const matched = action === 'like' && (p.id === state.firstPick || LIKES_YOU.has(p.id));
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
  matchAnswers: async () => ({ answers: { ...mine.answers }, priorities: [...mine.priorities], privateAnswers: mine.privateAnswers }),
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
