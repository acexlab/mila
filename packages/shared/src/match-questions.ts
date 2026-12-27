import type { Intent } from './enums';

/**
 * The personal questions people answer while they create an account, and the one place that turns
 * two people's answers into a score. Discover and the Live matcher both use it, so they agree.
 *
 * Ids are stored in the database: never rename or reuse one. Changing the wording is fine as long
 * as the meaning stays the same.
 */
export interface MatchOption {
  id: string;
  label: string;
  /** Read back to the person who picked it. */
  recap: string;
  /** Shown to both people when they picked the same thing. Left out where it would say nothing. */
  both?: string;
  /** "Haven't decided": goes reasonably well with every other answer. */
  neutral?: boolean;
}
export interface MatchQuestion {
  id: string;
  /** Short name of the subject, for lists. */
  topic: string;
  /** {name} is replaced with the person's own first name. */
  title: string;
  hint?: string;
  /**
   * same: equal answers fit. scale: options are in order and close ones fit too.
   * overlap: several picks, more in common is better.
   */
  fit: 'same' | 'scale' | 'overlap';
  max: number;
  options: MatchOption[];
  /** Follows a shared answer as an icebreaker. Public questions only. */
  ask?: string;
  /** Asked only when one of these interests (slugs) was picked. */
  interests?: string[];
  /** Asked only for these intents. */
  intents?: Intent[];
}

/** Other people see an answer only when they gave the same one. */
export const MATCH_QUESTIONS: MatchQuestion[] = [
  {
    id: 'sunday', topic: 'Sundays', title: "It's Sunday, 4 pm. Where do we find you, {name}?", fit: 'same', max: 1, ask: 'What does your perfect Sunday look like?',
    options: [
      { id: 'home', label: 'At home, happily doing nothing', recap: 'Sundays are for doing nothing at home', both: 'You both keep Sundays free for doing nothing' },
      { id: 'friends', label: 'Out with friends, no plan', recap: 'Sundays go to friends, with no plan', both: 'You both spend Sundays out with friends' },
      { id: 'drive', label: 'On a drive to a beach or the hills', recap: 'By Sunday afternoon you are halfway to a beach or the hills', both: 'You would both be on a drive by Sunday afternoon' },
      { id: 'family', label: "At a family lunch that hasn't ended", recap: 'Sunday lunch with family runs into the evening', both: 'You both have Sunday lunches that run into the evening' },
      { id: 'project', label: 'Lost in something I am making', recap: 'You spend Sundays making something of your own', both: 'You both spend Sundays making things' },
    ],
  },
  {
    id: 'recharge', topic: 'Energy', title: 'After a long week, what brings you back to life?', fit: 'scale', max: 1, ask: 'What was your last really good evening?',
    options: [
      { id: 'crowd', label: 'A full house and loud music', recap: 'A loud, full house brings you back to life', both: 'A full house brings you both back to life' },
      { id: 'few', label: 'Two or three close friends', recap: 'You recharge with two or three close friends', both: 'You both recharge with a few close friends' },
      { id: 'one', label: 'One person, one long talk', recap: 'One long talk sets you right', both: 'One long talk sets you both right' },
      { id: 'alone', label: 'My own company', recap: 'You recharge on your own', both: 'You both need time on your own' },
    ],
  },
  {
    id: 'texting', topic: 'Texting', title: 'You like someone. How does your texting look?', fit: 'scale', max: 1, ask: "What's the best message you got this week?",
    options: [
      { id: 'all_day', label: 'All day, about everything', recap: 'You text all day, about everything', both: 'You both text all day' },
      { id: 'daily', label: 'A good chat every day', recap: 'You like one good chat a day', both: 'You both like one good chat a day' },
      { id: 'when_needed', label: "When there's something to say", recap: "You text when there's something to say", both: "You both text when there's something to say" },
      { id: 'call', label: "I'd rather call or meet", recap: 'You would rather call or meet than text', both: 'You would both rather call than text' },
    ],
  },
  {
    id: 'care', topic: 'Feeling cared for', title: 'What makes you feel really cared for?', hint: 'Pick up to two.', fit: 'overlap', max: 2, ask: 'Who makes you feel most cared for?',
    options: [
      { id: 'time', label: 'Their full attention', recap: 'full attention', both: 'Full attention matters to you both' },
      { id: 'words', label: 'Hearing it said out loud', recap: 'hearing it said out loud', both: 'You both like to hear it said out loud' },
      { id: 'help', label: 'Small things done without asking', recap: 'small things done without asking', both: 'You both notice small things done without asking' },
      { id: 'food', label: 'Being fed', recap: 'being fed', both: 'For you both, food is love' },
      { id: 'remember', label: 'Them remembering tiny details', recap: 'someone remembering tiny details', both: 'You both love it when someone remembers tiny details' },
    ],
  },
  {
    id: 'after_fight', topic: 'After an argument', title: 'You two just had a small fight. What do you do next?', fit: 'same', max: 1, ask: 'What was the silliest fight you ever had?',
    options: [
      { id: 'talk', label: 'Talk it out right away', recap: 'You talk a fight out right away', both: 'You both talk things out right away' },
      { id: 'space', label: 'Take an hour, then talk', recap: 'You take an hour after a fight, then talk', both: 'You both take a little space, then talk' },
      { id: 'joke', label: 'Send a joke and see if it lands', recap: 'You break the ice after a fight with a joke', both: 'You both make up with a joke' },
      { id: 'quiet', label: 'Go quiet and hope they ask', recap: 'You go quiet after a fight and hope they ask' },
    ],
  },
  {
    id: 'family', topic: 'Family', title: 'When does your family hear about someone you are seeing?', fit: 'scale', max: 1, ask: 'What would your family ask first?',
    options: [
      { id: 'early', label: 'Early. They know everything', recap: 'Your family hears about it early', both: 'Both your families hear about it early' },
      { id: 'serious', label: "Once it's serious", recap: "Your family hears about it once it's serious", both: "You would both tell family once it's serious" },
      { id: 'decided', label: 'After I have decided', recap: 'Your family hears about it after you have decided', both: 'You both decide first and tell family after' },
    ],
  },
  {
    id: 'future', topic: 'The next five years', title: 'Five years from now, where is home, {name}?', fit: 'same', max: 1, ask: 'Five years from now, what does home look like?', intents: ['long_term', 'figuring_it_out'],
    options: [
      { id: 'kerala', label: 'Kerala, always', recap: 'Home stays in Kerala', both: 'You both see a future in Kerala' },
      { id: 'india', label: 'Another city in India', recap: 'You see yourself in another Indian city', both: 'You both see yourselves in another Indian city' },
      { id: 'abroad', label: 'Somewhere abroad', recap: 'You see yourself living abroad', both: 'You both see yourselves abroad' },
      { id: 'undecided', label: 'Wherever life goes', recap: 'You are open about where home will be', neutral: true },
    ],
  },
  {
    id: 'first_plan', topic: 'First plans', title: 'A new friend is free this Saturday. What do you suggest?', fit: 'same', max: 1, ask: 'Where would you take a new friend first?', intents: ['friendship_first'],
    options: [
      { id: 'chai', label: 'Chai and a long walk', recap: 'Your first plan is chai and a long walk', both: 'You would both suggest chai and a long walk' },
      { id: 'eat', label: 'Eating at three places in one evening', recap: 'Your first plan is three places to eat in one evening', both: 'You would both plan an evening around food' },
      { id: 'do', label: 'Trying something neither of us has done', recap: 'Your first plan is something new for both', both: 'You would both suggest trying something new' },
      { id: 'group', label: 'Joining my friends', recap: 'You bring new people straight into your group', both: 'You both bring new people into the group' },
    ],
  },
  {
    id: 'beginning', topic: 'Beginnings', title: 'How do good things usually begin for you?', fit: 'scale', max: 1, ask: "What tells you it's going somewhere?",
    options: [
      { id: 'friends', label: 'As friends, slowly', recap: 'Good things begin slowly for you, as friends', both: 'You both like to start as friends' },
      { id: 'dates', label: 'A few dates, then I know', recap: 'You need a few dates before you know', both: 'You both need a few dates to know' },
      { id: 'instant', label: 'I know in the first hour', recap: 'You know within the first hour', both: 'You both know within the first hour' },
    ],
  },
  {
    id: 'laugh', topic: 'Humour', title: 'What makes you laugh until it hurts?', fit: 'same', max: 1, ask: 'When did you last laugh until it hurt?',
    options: [
      { id: 'dialogues', label: 'A film dialogue at the perfect moment', recap: 'A well-timed film dialogue finishes you', both: 'A well-timed film dialogue finishes you both' },
      { id: 'dry', label: 'Something dry, said with a straight face', recap: 'You like your humour dry', both: 'You both like your humour dry' },
      { id: 'silly', label: 'Pure silliness', recap: 'Pure silliness gets you every time', both: 'Pure silliness gets you both' },
      { id: 'stories', label: 'Stories about people we know', recap: 'You laugh hardest at stories about people you know', both: 'You both live for a good story about someone you know' },
    ],
  },
  {
    id: 'language', topic: 'Language', title: 'Which language are you funniest in?', fit: 'scale', max: 1, ask: 'Which Malayalam word has no good translation?',
    options: [
      { id: 'malayalam', label: 'Malayalam', recap: 'You are funniest in Malayalam', both: 'You are both funniest in Malayalam' },
      { id: 'manglish', label: 'Manglish, always mixing', recap: 'You are funniest in Manglish', both: 'You both speak fluent Manglish' },
      { id: 'english', label: 'English', recap: 'You are funniest in English', both: 'You are both funniest in English' },
    ],
  },
  {
    id: 'late_talk', topic: 'Late-night talks', title: "It's 1 am and neither of you wants to hang up. What are you talking about?", fit: 'same', max: 1, ask: 'What could you talk about until 2 am?',
    options: [
      { id: 'childhood', label: 'Growing up', recap: 'At 1 am you talk about growing up', both: 'At 1 am you both talk about growing up' },
      { id: 'ideas', label: 'Big questions with no answers', recap: 'At 1 am you get into the big questions', both: 'At 1 am you both get into the big questions' },
      { id: 'plans', label: 'What we want from life', recap: 'At 1 am you talk about what you want from life', both: 'At 1 am you both talk about what you want from life' },
      { id: 'nothing', label: 'Absolutely nothing important', recap: 'At 1 am you talk about nothing important, for hours', both: 'You can both talk about nothing for hours' },
    ],
  },
  {
    id: 'payday', topic: 'Payday', title: 'Salary just landed. What goes first?', fit: 'same', max: 1, ask: "What's the best thing you ever spent a salary on?",
    options: [
      { id: 'save', label: 'Savings, before I can touch it', recap: 'Savings come first on payday', both: 'You both save first on payday' },
      { id: 'trip', label: 'The next trip', recap: 'Payday money goes to the next trip', both: 'Payday means the next trip for you both' },
      { id: 'treat', label: 'Food for everyone', recap: 'On payday you feed everyone', both: 'You both treat everyone on payday' },
      { id: 'want', label: 'That thing in my cart', recap: 'On payday you buy the thing in your cart', both: 'You both empty the cart on payday' },
    ],
  },
  // Follow-ups to what the person said they are into.
  {
    id: 'cinema', topic: 'Cinema', title: 'Which film can you watch again tonight?', fit: 'same', max: 1, ask: 'Which film would you show me first?', interests: ['cinema', 'theatre'],
    options: [
      { id: 'classics', label: 'An old Malayalam classic', recap: 'You can rewatch the old Malayalam classics forever', both: 'You both rewatch old Malayalam classics' },
      { id: 'new_wave', label: 'New Malayalam cinema', recap: 'You follow new Malayalam cinema closely', both: 'You both follow new Malayalam cinema' },
      { id: 'mass', label: 'A mass film, first day first show', recap: 'You are there first day, first show', both: 'You are both first day, first show people' },
      { id: 'world', label: 'Something with subtitles', recap: 'You go looking for films with subtitles', both: 'You both go looking for films with subtitles' },
    ],
  },
  {
    id: 'music', topic: 'Music', title: "Window seat, long bus ride, rain. What's playing?", fit: 'same', max: 1, ask: 'Which song do you never skip?', interests: ['music', 'carnatic-music', 'dance'],
    options: [
      { id: 'old', label: 'Yesudas, Chithra, the old songs', recap: 'A rainy window seat means the old Malayalam songs', both: 'Rain and a window seat mean old songs for you both' },
      { id: 'classical', label: 'Carnatic or instrumental', recap: 'A rainy window seat means Carnatic or instrumental', both: 'You would both put on Carnatic or instrumental' },
      { id: 'indie', label: 'An indie band nobody knows yet', recap: 'You find the bands before everyone else', both: 'You both find the bands before everyone else' },
      { id: 'loud', label: 'Hip-hop, turned up', recap: 'Hip-hop, turned up, in any weather', both: 'You would both turn the hip-hop up' },
    ],
  },
  {
    id: 'food', topic: 'Food', title: '11 pm and hungry. What are you getting?', fit: 'same', max: 1, ask: "Where's the best place to eat at 11 pm?", interests: ['street-food', 'cooking', 'coffee', 'tea'],
    options: [
      { id: 'thattukada', label: 'Porotta and beef at a thattukada', recap: 'At 11 pm you are at a thattukada', both: 'At 11 pm you are both at a thattukada' },
      { id: 'dosa', label: 'Hot dosa and chutney', recap: 'At 11 pm it has to be hot dosa', both: 'At 11 pm you both want hot dosa' },
      { id: 'cook', label: "Whatever I can cook from what's there", recap: 'At 11 pm you cook from whatever is there', both: 'At 11 pm you both start cooking' },
      { id: 'sweet', label: 'Something sweet, no questions', recap: 'At 11 pm you want something sweet', both: 'At 11 pm you both want something sweet' },
    ],
  },
  {
    id: 'outdoors', topic: 'Trips', title: 'Three days off. How does the trip go?', fit: 'same', max: 1, ask: 'Where are you going next?', interests: ['trekking', 'travel', 'beaches', 'cycling', 'photography'],
    options: [
      { id: 'planned', label: 'Booked weeks ago, with a list', recap: 'Your trips are booked weeks ahead, with a list', both: 'You both plan trips weeks ahead' },
      { id: 'go', label: 'Bag packed in ten minutes', recap: 'You pack in ten minutes and go', both: 'You both pack in ten minutes and go' },
      { id: 'summit', label: 'Up before sunrise, walking uphill', recap: 'On a trip you are walking uphill before sunrise', both: 'You are both up before sunrise on a trip' },
      { id: 'slow', label: 'One quiet place, no moving', recap: 'Your best trip is one quiet place', both: 'You both like one quiet place on a trip' },
    ],
  },
  {
    id: 'sport', topic: 'Match day', title: 'Big match tonight. Who are you?', fit: 'same', max: 1, ask: 'Which match do you still talk about?', interests: ['football', 'cricket', 'gym', 'kalaripayattu'],
    options: [
      { id: 'flex', label: 'The one who put up the flex board', recap: 'On match day you put up the flex board', both: 'You both go all in on match day' },
      { id: 'analyst', label: 'The one explaining the tactics', recap: 'On match day you explain the tactics', both: 'You both explain the tactics' },
      { id: 'player', label: "I'd rather play than watch", recap: 'You would rather play than watch', both: 'You would both rather play than watch' },
      { id: 'snacks', label: 'There for the snacks', recap: 'On match day you come for the snacks', both: 'You both come for the snacks' },
    ],
  },
  {
    id: 'mind', topic: 'Curiosity', title: "What's most likely to keep you up past 2 am?", fit: 'same', max: 1, ask: 'What kept you up last time?', interests: ['reading', 'poetry', 'art', 'gaming', 'tech', 'startups', 'board-games'],
    options: [
      { id: 'book', label: 'One more chapter', recap: 'One more chapter keeps you up past 2', both: 'One more chapter keeps you both up' },
      { id: 'game', label: 'One more round', recap: 'One more round keeps you up past 2', both: 'One more round keeps you both up' },
      { id: 'idea', label: 'An idea I have to try now', recap: 'New ideas keep you up past 2', both: 'New ideas keep you both up' },
      { id: 'debate', label: 'A debate that got out of hand', recap: 'A good debate keeps you up past 2', both: 'A good debate keeps you both up' },
    ],
  },
];

/**
 * Asked separately, with their own consent. Only the matching code reads these answers. Never put one,
 * or anything worked out from one, in a response about another person.
 */
export const PRIVATE_QUESTIONS: MatchQuestion[] = [
  {
    id: 'children', topic: 'Children', title: 'Do you want children?', fit: 'scale', max: 1,
    options: [
      { id: 'yes', label: 'Yes', recap: '' },
      { id: 'maybe', label: 'Maybe', recap: '' },
      { id: 'no', label: 'No', recap: '' },
      { id: 'unsure', label: "Don't know yet", recap: '', neutral: true },
    ],
  },
  {
    id: 'faith', topic: 'Faith', title: 'How big a part does faith play in your life?', hint: "We don't ask which one.", fit: 'scale', max: 1,
    options: [
      { id: 'central', label: 'Big', recap: '' },
      { id: 'some', label: 'Some', recap: '' },
      { id: 'little', label: 'Little', recap: '' },
      { id: 'none', label: 'None', recap: '' },
    ],
  },
  {
    id: 'smoking', topic: 'Smoking', title: 'Do you smoke?', fit: 'scale', max: 1,
    options: [
      { id: 'no', label: 'No', recap: '' },
      { id: 'sometimes', label: 'Sometimes', recap: '' },
      { id: 'yes', label: 'Yes', recap: '' },
    ],
  },
  {
    id: 'drinking', topic: 'Drinking', title: 'Do you drink?', fit: 'scale', max: 1,
    options: [
      { id: 'no', label: 'No', recap: '' },
      { id: 'sometimes', label: 'Sometimes', recap: '' },
      { id: 'yes', label: 'Yes', recap: '' },
    ],
  },
];

/** Version of the consent text for the private questions. Raise it when the text or the questions change. */
export const PRIVATE_ANSWERS_CONSENT_VERSION = '2026-12-25';
export const MIN_MATCH_ANSWERS = 8;
export const MAX_FOLLOW_UPS = 5;
export const MAX_PRIORITIES = 3;

/** Question id to the picked option ids. */
export type Answers = Record<string, string[]>;
export interface MatchProfile {
  answers: Answers;
  /** Questions this person said matter most. */
  priorities: string[];
  /** Server only. */
  privateAnswers?: Answers;
}

/** The questions for one person: the shared ones that suit their intent, then follow-ups in the order they picked interests. */
export function questionsFor(p: { intent: string | null; interestSlugs: string[] }): MatchQuestion[] {
  const core = MATCH_QUESTIONS.filter((q) => !q.interests && (!q.intents || q.intents.includes((p.intent ?? 'long_term') as Intent)));
  const follow: MatchQuestion[] = [];
  for (const slug of p.interestSlugs) {
    const q = MATCH_QUESTIONS.find((x) => x.interests?.includes(slug));
    if (q && !follow.includes(q)) follow.push(q);
  }
  return [...core, ...follow.slice(0, MAX_FOLLOW_UPS)];
}

/** One line that reads a person's own answer back to them. */
export function recapLine(q: MatchQuestion, picked: string[]): string {
  const parts = q.options.filter((o) => picked.includes(o.id)).map((o) => o.recap);
  return q.fit === 'overlap' ? `You feel cared for by ${parts.join(' and ')}` : (parts[0] ?? '');
}

/** Checks ids and counts against a question list. Returns a message, or null when everything is fine. */
export function answersProblem(questions: MatchQuestion[], answers: { questionId: string; optionIds: string[] }[]): string | null {
  const seen = new Set<string>();
  for (const a of answers) {
    const q = questions.find((x) => x.id === a.questionId);
    if (!q) return 'Unknown question';
    if (seen.has(q.id)) return 'Each question once';
    seen.add(q.id);
    if (new Set(a.optionIds).size !== a.optionIds.length || a.optionIds.length < 1 || a.optionIds.length > q.max) return `Pick up to ${q.max}`;
    if (!a.optionIds.every((id) => q.options.some((o) => o.id === id))) return 'Unknown answer';
  }
  return null;
}

/** How well two answers to one question go together, 0 to 1. */
export function answerFit(q: MatchQuestion, a: string[], b: string[]): number {
  if (q.fit === 'overlap') {
    const common = a.filter((x) => b.includes(x)).length;
    return common / Math.max(1, Math.min(a.length, b.length));
  }
  const [x, y] = [a[0], b[0]];
  if (x === y) return 1;
  const neutral = (id?: string) => q.options.find((o) => o.id === id)?.neutral;
  if (neutral(x) || neutral(y)) return 0.6;
  if (q.fit === 'same') return 0.2;
  const line = q.options.filter((o) => !o.neutral);
  const at = (id?: string) => line.findIndex((o) => o.id === id);
  if (at(x) < 0 || at(y) < 0) return 0.5;
  return 1 - Math.abs(at(x) - at(y)) / (line.length - 1);
}

const PRIORITY_WEIGHT = 4;
const PRIVATE_WEIGHT = 1.5;
/** Counts as this many average answers, so one lucky answer in common can't beat eight. */
const PRIOR_WEIGHT = 2;

/** 0 to 1. 0.5 means "we don't know": no shared questions, or people who joined before the questions existed. */
export function affinity(a: MatchProfile, b: MatchProfile): number {
  const oneWay = (me: MatchProfile) => {
    let sum = 0.5 * PRIOR_WEIGHT;
    let total = PRIOR_WEIGHT;
    const add = (questions: MatchQuestion[], x: Answers, y: Answers, weight: (id: string) => number) => {
      for (const q of questions) {
        const [p, r] = [x[q.id], y[q.id]];
        if (!p?.length || !r?.length) continue;
        const w = weight(q.id);
        sum += w * answerFit(q, p, r);
        total += w;
      }
    };
    add(MATCH_QUESTIONS, a.answers, b.answers, (id) => (me.priorities.includes(id) ? PRIORITY_WEIGHT : 1));
    add(PRIVATE_QUESTIONS, a.privateAnswers ?? {}, b.privateAnswers ?? {}, () => PRIVATE_WEIGHT);
    return sum / total;
  };
  return (oneWay(a) + oneWay(b)) / 2;
}

/** Questions both people answered the same way, most telling first: the viewer's priorities, then follow-ups. */
function shared(viewer: MatchProfile, other: MatchProfile): { q: MatchQuestion; both: string }[] {
  const rank = (q: MatchQuestion) => (viewer.priorities.includes(q.id) ? 0 : q.interests ? 1 : 2);
  // Reads only MATCH_QUESTIONS, so a private answer can never appear.
  return [...MATCH_QUESTIONS]
    .sort((x, y) => rank(x) - rank(y))
    .flatMap((q) => {
      const both = q.options.find((o) => o.both && viewer.answers[q.id]?.includes(o.id) && other.answers[q.id]?.includes(o.id))?.both;
      return both ? [{ q, both }] : [];
    });
}

/** What two people have in common, as lines to show them. */
export const commonGround = (viewer: MatchProfile, other: MatchProfile, limit = 3): string[] =>
  shared(viewer, other).slice(0, limit).map((x) => x.both);

export interface Icebreaker {
  /** What they share. */
  line: string;
  /** A question that follows from it. */
  ask: string;
}
/** Conversation starters made from what they have in common. */
export const icebreakers = (viewer: MatchProfile, other: MatchProfile, limit = 4): Icebreaker[] =>
  shared(viewer, other).slice(0, limit).map((x) => ({ line: x.both, ask: x.q.ask ?? '' }));
