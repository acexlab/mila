import { v7 } from 'uuid';
/** Time-ordered UUID v7 for every primary key (DATABASE.md). */
export const newId = (): string => v7();
/** Canonical pair order for live_sessions / matches (user_lo < user_hi). */
export const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);
