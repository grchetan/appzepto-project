/**
 * Recursively strips MongoDB operator keys (`$...`) and keys containing `.`
 * from plain objects and arrays to prevent NoSQL operator injection.
 */
export function sanitizeNoSql(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map(sanitizeNoSql);
  }
  if (input !== null && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      clean[key] = sanitizeNoSql(value);
    }
    return clean;
  }
  return input;
}

/**
 * Escapes HTML-significant characters and strips script tags / event handlers
 * from user-supplied text fields to mitigate stored XSS.
 */
export function sanitizeText(value: string): string {
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/on\w+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/[<>]/g, (ch) => (ch === '<' ? '&lt;' : '&gt;'))
    .trim();
}

export function sanitizeStringsDeep(input: unknown): unknown {
  if (typeof input === 'string') {
    return sanitizeText(input);
  }
  if (Array.isArray(input)) {
    return input.map(sanitizeStringsDeep);
  }
  if (input !== null && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      clean[key] = sanitizeStringsDeep(value);
    }
    return clean;
  }
  return input;
}
