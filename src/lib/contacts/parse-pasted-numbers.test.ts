import { describe, expect, it } from 'vitest';
import { parsePastedNumbers, formatPhoneNumber } from './parse-pasted-numbers';

describe('formatPhoneNumber', () => {
  it('formats 10-digit Indian numbers starting with 6-9 to +91', () => {
    expect(formatPhoneNumber('9000000001')).toBe('+919000000001');
    expect(formatPhoneNumber('9000000002')).toBe('+919000000002');
    expect(formatPhoneNumber('8888888888')).toBe('+918888888888');
    expect(formatPhoneNumber('6262626262')).toBe('+916262626262');
  });

  it('formats 11-digit numbers with leading 0 to +91', () => {
    expect(formatPhoneNumber('09000000001')).toBe('+919000000001');
  });

  it('formats 12-digit numbers with 91 prefix to +91', () => {
    expect(formatPhoneNumber('919000000001')).toBe('+919000000001');
  });

  it('preserves existing + prefix', () => {
    expect(formatPhoneNumber('+919000000001')).toBe('+919000000001');
    expect(formatPhoneNumber('+15551234567')).toBe('+15551234567');
  });

  it('cleans spaces, dashes, and parens', () => {
    expect(formatPhoneNumber('+91 90000 00001')).toBe('+919000000001');
    expect(formatPhoneNumber('(900) 000-0001')).toBe('+919000000001');
  });

  it('returns null for empty or too short input', () => {
    expect(formatPhoneNumber('')).toBeNull();
    expect(formatPhoneNumber('1234')).toBeNull();
  });
});

describe('parsePastedNumbers', () => {
  it('parses newline-separated phone numbers', () => {
    const text = `9000000001
9000000002
9823456789`;
    const res = parsePastedNumbers(text);
    expect(res.validCount).toBe(3);
    expect(res.duplicatesCount).toBe(0);
    expect(res.contacts).toEqual([
      { phone: '+919000000001' },
      { phone: '+919000000002' },
      { phone: '+919823456789' },
    ]);
  });

  it('parses comma-separated numbers', () => {
    const text = '9000000001, 9000000002, +919823456789';
    const res = parsePastedNumbers(text);
    expect(res.validCount).toBe(3);
  });

  it('parses numbers with names', () => {
    const text = `9000000001, First Customer
9000000002 - Example Store
Ramesh - 9823456789`;
    const res = parsePastedNumbers(text);
    expect(res.validCount).toBe(3);
    expect(res.contacts).toEqual([
      { phone: '+919000000001', name: 'First Customer' },
      { phone: '+919000000002', name: 'Example Store' },
      { phone: '+919823456789', name: 'Ramesh' },
    ]);
  });

  it('de-duplicates numbers across formats', () => {
    const text = `9000000001
+91 90000 00001
09000000001
9000000002`;
    const res = parsePastedNumbers(text);
    expect(res.validCount).toBe(2);
    expect(res.duplicatesCount).toBe(2);
  });
});
