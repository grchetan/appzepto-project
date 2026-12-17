import { describe, expect, it } from 'vitest';
import { sanitizeNoSql, sanitizeText } from '../../backend/src/utils/sanitize';

describe('Security Sanitizers (NoSQL Injection & XSS)', () => {
  it('strips MongoDB operator keys ($) and dotted keys recursively', () => {
    const payload = {
      email: 'user@example.com',
      password: { $gt: '' },
      nested: { 'role.admin': true, safe: 'ok', $where: '1==1' },
    };
    const sanitized = sanitizeNoSql(payload) as Record<string, unknown>;
    expect(sanitized.email).toBe('user@example.com');
    expect(sanitized.password).toEqual({});
    expect(sanitized.nested).toEqual({ safe: 'ok' });
  });

  it('removes script tags, event handlers, and angle brackets to mitigate XSS', () => {
    const dirty = `<script>alert("xss")</script><img src=x onerror="steal()" />Hello`;
    const clean = sanitizeText(dirty);
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('onerror=');
    expect(clean).toContain('Hello');
  });
});
