import { expect, test } from 'bun:test';
import { deobfuscate, obfuscate } from '../src/net/obfuscate.ts';

const config = [
  {
    urls: ['turn:relay.example.com:443', 'turns:relay.example.com:443?transport=tcp'],
    username: 'user-123',
    credential: 's3cret',
  },
];

test('round-trips, contains no plaintext, and differs per call', () => {
  const a = obfuscate(config);
  const b = obfuscate(config);
  expect(deobfuscate(a)).toEqual(config);
  expect(a).not.toBe(b);
  for (const needle of ['turn', 'relay', 'example', 'user-123', 's3cret']) {
    expect(a.includes(needle)).toBe(false);
    expect(atob(a.split('.')[1]!).includes(needle)).toBe(false);
  }
});

test('garbage decodes to undefined instead of throwing', () => {
  expect(deobfuscate('')).toBeUndefined();
  expect(deobfuscate('nope')).toBeUndefined();
  expect(deobfuscate('!!.??')).toBeUndefined();
});
