import type {
  GrievanceDto, LegalContact, LegalDoc, LegalDocument, LimitsDto, LiveSessionDto, MatchAnswersDto, MatchAnswersPutInput, MatchSummaryDto, MeDto, MessageDto, PhotoCheckStartDto, Plan, PreferencesPatchInput, PublicProfileDto, TokenPair,
} from '@mila/shared';

export type { PhotoCheckStartDto, LimitsDto, LiveSessionDto, MatchSummaryDto, MeDto, MessageDto, PublicProfileDto, TokenPair };
export type Mode = 'audio' | 'chat';
/** Photo source: a URL from the API, or a bundled image in mock mode. */
export type Img = string | number;

export interface Card extends Omit<PublicProfileDto, 'photos'> {
  photos: { id: string; url: Img }[];
}
export interface Catalog {
  cities: { id: number; name: string }[];
  prompts: { id: number; text: string }[];
  interests: { id: number; slug: string; label: string }[];
}
export interface LiveSession extends Omit<LiveSessionDto, 'partner' | 'revealedPhotoUrl'> {
  partner: Omit<LiveSessionDto['partner'], 'blurredPhotoUrl'> & { blurredPhotoUrl: Img | null };
  revealedPhotoUrl?: Img | null;
}
export type LiveCurrent =
  | { state: 'idle' }
  | { state: 'timeout' }
  | { state: 'queued'; mode: Mode; joinedAt: string }
  | { state: 'session' | 'ended'; session: LiveSession };
export interface ChatLine {
  id: string;
  clientMsgId: string;
  body: string;
  fromMe: boolean;
  createdAt: string;
}
export interface Match extends Omit<MatchSummaryDto, 'partner'> {
  partner: Omit<MatchSummaryDto['partner'], 'photoUrl'> & { photoUrl: Img | null };
}

export interface DataExport {
  status: 'none' | 'pending' | 'ready' | 'failed';
  downloadUrl: string | null;
  expiresAt: string | null;
}

export interface LegalInfo {
  versions: Record<LegalDoc, string>;
  contact: LegalContact | null;
  texts: Record<LegalDoc, LegalDocument>;
}

export interface Backend {
  startOtp(phone: string): Promise<{ devCode?: string }>;
  verifyOtp(phone: string, code: string): Promise<TokenPair>;
  /** Android can read the SMS itself. Calls back once that has signed the person in. */
  onAutoSignIn?(done: () => void): () => void;
  /** Only builds with Firebase have push. */
  savePushToken?(token: string): Promise<void>;
  restore(): Promise<boolean>;
  logout(): Promise<void>;
  me(): Promise<MeDto>;
  catalog(): Promise<Catalog>;
  /** The texts people agree to come from the server, so the recorded version is the one they read. */
  legal(): Promise<LegalInfo>;
  ageCheck(birthDate: string): Promise<void>;
  saveProfile(p: { firstName?: string; gender?: string; intent?: string; cityId?: number }): Promise<void>;
  savePrompts(p: { promptId: number; answer: string }[]): Promise<void>;
  saveInterests(ids: number[]): Promise<void>;
  /** The server refuses a filter that the person's plan does not include. */
  savePreferences(p: PreferencesPatchInput): Promise<void>;
  /** Demo only: switches the plan, so every one can be tried without paying. */
  tryPlan?(plan: Plan): void;
  acceptConsents(): Promise<void>;
  uploadPhoto(uri: string, position: number): Promise<void>;
  /** Records the consent the person just gave and picks the pose. */
  startPhotoCheck(): Promise<PhotoCheckStartDto>;
  sendSelfie(check: PhotoCheckStartDto, uri: string): Promise<void>;
  /** Withdraws the consent: deletes the selfie and the badge. */
  deletePhotoCheck(): Promise<void>;
  candidates(cursor?: string | null): Promise<{ profiles: Card[]; nextCursor: string | null; limits: LimitsDto }>;
  swipe(targetId: string, action: 'like' | 'pass', idempotencyKey: string): Promise<{ matched: boolean; matchId: string | null; remaining: number }>;
  undo(): Promise<{ undoneTargetId: string }>;
  matches(): Promise<Match[]>;
  messages(matchId: string): Promise<MessageDto[]>;
  send(matchId: string, clientMsgId: string, body: string): Promise<MessageDto>;
  markRead(matchId: string): Promise<void>;
  block(userId: string): Promise<void>;
  report(p: { userId?: string; context: string; contextId?: string; reason: string }): Promise<void>;
  setPaused(paused: boolean): Promise<void>;
  deleteAccount(): Promise<void>;
  grievance(p: { category: string; message: string }): Promise<void>;
  grievances(): Promise<GrievanceDto[]>;
  appeal(message: string): Promise<void>;
  /** Everything MILA holds about the user. Ready after a few seconds, then downloadable for 24 h. */
  requestExport(): Promise<DataExport>;
  exportStatus(): Promise<DataExport>;
  liveJoin(mode: Mode): Promise<void>;
  liveLeaveQueue(mode: Mode): Promise<void>;
  liveHeartbeat(): Promise<void>;
  liveCurrent(): Promise<LiveCurrent>;
  liveSession(id: string): Promise<LiveSession>;
  liveLeave(id: string): Promise<void>;
  /** Short-lived LiveKit grant for an audio session (audio-only, never recorded). null = no audio server (mock mode). */
  liveAudioToken(id: string): Promise<{ url: string; token: string; room: string } | null>;
  liveSkip(id: string): Promise<void>;
  liveLike(id: string): Promise<{ matched: boolean; matchId: string | null }>;
  liveDecide(id: string, decision: 'continue' | 'pass'): Promise<{ matched: boolean | null; matchId?: string | null }>;
  liveMessages(id: string, after?: string): Promise<ChatLine[]>;
  liveSend(id: string, clientMsgId: string, body: string): Promise<ChatLine>;
  /** Partner who is the other side of a match, for the match screen. */
  findUserByMatch?(matchId: string): Promise<Match | undefined>;
  /** The person's own sign-up answers. */
  matchAnswers(): Promise<MatchAnswersDto>;
  saveMatchAnswers(b: MatchAnswersPutInput): Promise<void>;
  /** Saving records the consent the person just gave; deleting withdraws it. */
  savePrivateAnswers(answers: MatchAnswersPutInput['answers']): Promise<void>;
  deletePrivateAnswers(): Promise<void>;
  /** Same for religion, which has a consent of its own. */
  saveReligion(religion: string): Promise<void>;
  deleteReligion(): Promise<void>;
}
