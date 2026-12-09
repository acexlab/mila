import { MOCK } from './config';
import { httpBackend } from './http-backend';
import { mockBackend } from './mock-backend';
import type { Backend } from './types';

export const backend: Backend = MOCK ? mockBackend : httpBackend;
export * from './types';
export { ApiError } from './errors';
export { MOCK, API_URL } from './config';
