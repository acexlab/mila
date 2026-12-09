export const IMAGE_MODERATION = Symbol('IMAGE_MODERATION');
export type ModerationVerdict = { verdict: 'safe' | 'unsure' | 'unsafe'; labels: string[] };
export interface ImageModerationProvider {
  check(image: Buffer): Promise<ModerationVerdict>;
}
/** Dev/test: everything is safe. Production swaps in Rekognition or Vision SafeSearch. */
export class MockImageModerationProvider implements ImageModerationProvider {
  async check(): Promise<ModerationVerdict> {
    return { verdict: 'safe', labels: [] };
  }
}
