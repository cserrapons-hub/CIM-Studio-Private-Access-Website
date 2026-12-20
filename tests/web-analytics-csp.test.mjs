import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('Web Analytics permits only the official automatic beacon and preserves Turnstile and CSP protections', () => {
  const headers = readFileSync(new URL('../_headers', import.meta.url), 'utf8');
  const policy = headers.match(/^\s*Content-Security-Policy: (.+)$/m)?.[1];
  assert.ok(policy);
  const directives = Object.fromEntries(policy.split(';').map(directive => {
    const [name, ...values] = directive.trim().split(/\s+/);
    return [name, values];
  }));
  assert.deepEqual(directives, {
    'default-src': ["'self'"],
    'script-src': ["'self'", 'https://challenges.cloudflare.com', 'https://static.cloudflareinsights.com/beacon.min.js', 'https://static.cloudflareinsights.com/beacon.min.js/'],
    'connect-src': ["'self'", 'https://challenges.cloudflare.com'],
    'frame-src': ['https://challenges.cloudflare.com'],
    'style-src': ["'self'"],
    'img-src': ["'self'", 'data:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"]
  });
});
