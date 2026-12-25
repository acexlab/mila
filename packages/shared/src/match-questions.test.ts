import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  affinity, answerFit, answersProblem, commonGround, icebreakers, MATCH_QUESTIONS, MAX_FOLLOW_UPS, MIN_MATCH_ANSWERS, PRIVATE_QUESTIONS, questionsFor, recapLine,
  type Answers, type MatchProfile,
} from './match-questions';

const who = (answers: Answers = {}, priorities: string[] = [], privateAnswers: Answers = {}): MatchProfile => ({ answers, priorities, privateAnswers });
const q = (id: string) => [...MATCH_QUESTIONS, ...PRIVATE_QUESTIONS].find((x) => x.id === id)!;

test('question and option ids are unique, fit the database, and public questions have an icebreaker', () => {
  const all = [...MATCH_QUESTIONS, ...PRIVATE_QUESTIONS];
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  for (const x of all) {
    assert.ok(x.id.length <= 40 && x.max <= 3);
    assert.equal(new Set(x.options.map((o) => o.id)).size, x.options.length);
  }
  for (const x of MATCH_QUESTIONS) assert.ok(x.ask && x.options.every((o) => o.recap), x.id);
  for (const x of PRIVATE_QUESTIONS) assert.ok(!x.ask && x.options.every((o) => !o.both && !o.recap), x.id);
});

test('questions follow the intent and the interests, in the order they were picked', () => {
  const ids = (intent: string, interestSlugs: string[]) => questionsFor({ intent, interestSlugs }).map((x) => x.id);
  const plain = ids('long_term', []);
  assert.ok(plain.length >= MIN_MATCH_ANSWERS && plain.includes('future') && !plain.includes('first_plan'));
  assert.ok(ids('friendship_first', []).includes('first_plan'));
  assert.deepEqual(ids('long_term', ['trekking', 'cinema', 'travel']).slice(plain.length), ['outdoors', 'cinema']);
  assert.equal(ids('long_term', ['trekking', 'cinema', 'music', 'tea', 'football', 'reading']).length, plain.length + MAX_FOLLOW_UPS);
});

test('fit: same, scale, overlap and undecided', () => {
  assert.equal(answerFit(q('sunday'), ['home'], ['home']), 1);
  assert.ok(answerFit(q('sunday'), ['home'], ['drive']) < 0.5);
  assert.ok(answerFit(q('texting'), ['all_day'], ['daily']) > answerFit(q('texting'), ['all_day'], ['call']));
  assert.equal(answerFit(q('care'), ['time', 'food'], ['food', 'words']), 0.5);
  assert.equal(answerFit(q('children'), ['yes'], ['no']), 0);
  assert.equal(answerFit(q('children'), ['yes'], ['unsure']), 0.6);
});

test('affinity: neutral without answers, symmetric, priorities and private answers count', () => {
  assert.equal(affinity(who(), who({ sunday: ['home'] })), 0.5);
  const a = who({ sunday: ['home'], laugh: ['dry'] }, ['laugh']);
  const b = who({ sunday: ['drive'], laugh: ['dry'] });
  const c = who({ sunday: ['home'], laugh: ['silly'] });
  assert.equal(affinity(a, b), affinity(b, a));
  assert.ok(affinity(a, b) > affinity(a, c));
  const yes = who({}, [], { children: ['yes'] });
  assert.ok(affinity(yes, who({}, [], { children: ['yes'] })) > 0.5);
  assert.ok(affinity(yes, who({}, [], { children: ['no'] })) < 0.5);
});

test('common ground shows only equal public answers, what matters to the viewer first', () => {
  const a = who({ sunday: ['home'], cinema: ['mass'], future: ['undecided'], laugh: ['dry'] }, ['laugh'], { faith: ['central'] });
  const b = who({ sunday: ['home'], cinema: ['mass'], future: ['undecided'], laugh: ['dry'] }, [], { faith: ['central'] });
  assert.deepEqual(commonGround(a, b), ['You both like your humour dry', 'You are both first day, first show people', 'You both keep Sundays free for doing nothing']);
  assert.deepEqual(icebreakers(a, b)[0], { line: 'You both like your humour dry', ask: 'When did you last laugh until it hurt?' });
  assert.deepEqual(commonGround(who({}, [], { faith: ['central'] }), who({}, [], { faith: ['central'] })), []);
});

test('checks answers and reads them back', () => {
  assert.equal(answersProblem(MATCH_QUESTIONS, [{ questionId: 'care', optionIds: ['time', 'food'] }]), null);
  for (const bad of [
    [{ questionId: 'faith', optionIds: ['central'] }], [{ questionId: 'sunday', optionIds: ['x'] }], [{ questionId: 'sunday', optionIds: ['home', 'drive'] }],
    [{ questionId: 'sunday', optionIds: ['home'] }, { questionId: 'sunday', optionIds: ['home'] }],
  ]) assert.ok(answersProblem(MATCH_QUESTIONS, bad));
  assert.equal(recapLine(q('care'), ['time', 'food']), 'You feel cared for by full attention and being fed');
});
