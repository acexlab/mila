import { existsSync } from 'node:fs';

/**
 * Loads apps/api/.env for local commands (dev, seed, bots). Import this first in every entry point.
 * Variables that are already set win, so containers and CI are not affected.
 */
if (process.env.NODE_ENV !== 'test' && existsSync('.env')) process.loadEnvFile('.env');
