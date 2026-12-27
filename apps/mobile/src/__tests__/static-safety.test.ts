import fs from 'fs';
import path from 'path';

/** Source-level guards for the agent rules: no token storage outside SecureStore, no logging. */
const root = path.join(__dirname, '..');
const files: string[] = [];
const walk = (d: string) => {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) {
      if (f !== '__tests__') walk(p);
    } else if (/\.(ts|tsx)$/.test(f)) files.push(p);
  }
};
walk(root);

describe('source safety', () => {
  it('never uses AsyncStorage (tokens live in memory + SecureStore only)', () => {
    expect(files.filter((f) => /from ['"]@react-native-async-storage/.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
  });
  it('has no console logging that could leak tokens, phones or messages', () => {
    expect(files.filter((f) => /console\.(log|info|debug|warn)\(/.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
  });
  it('never records calls or enables LiveKit egress', () => {
    expect(files.filter((f) => /egress|MediaRecorder|startRecording|roomRecord/i.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
  });
  it('never requests device location', () => {
    expect(files.filter((f) => fs.readFileSync(f, 'utf8').includes('expo-location'))).toEqual([]);
  });
});
