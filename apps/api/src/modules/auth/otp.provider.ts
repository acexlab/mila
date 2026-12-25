import { Injectable } from '@nestjs/common';

export const OTP_PROVIDER = Symbol('OTP_PROVIDER');
export interface OtpProvider {
  readonly name: string;
  send(phoneE164: string, code: string): Promise<void>;
}

/**
 * Local development only (env validation refuses `otp` in production).
 * Writes the code to the API terminal, never to the structured log.
 */
@Injectable()
export class ConsoleOtpProvider implements OtpProvider {
  readonly name = 'console';
  async send(phoneE164: string, code: string) {
    if (process.env.NODE_ENV === 'production') throw new Error('ConsoleOtpProvider is disabled in production');
    if (process.env.NODE_ENV !== 'development') return; // tests and staging: nothing is printed
    process.stdout.write(`\n[DEV OTP] ${phoneE164.slice(0, 3)}•••••${phoneE164.slice(-4)} → ${code}\n\n`);
  }
}
