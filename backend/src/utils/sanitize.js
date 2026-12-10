/**
 * Server-side sanitization & XSS protection helpers.
 * Strips dangerous HTML/script tags and control characters from text inputs.
 */

const DANGEROUS_PATTERNS = [
  /<\s*script\b[^>]*>([\s\S]*?)<\s*\/\s*script\s*>/gi,
  /<\s*iframe\b[^>]*>([\s\S]*?)<\s*\/\s*iframe\s*>/gi,
  /<\s*object\b[^>]*>([\s\S]*?)<\s*\/\s*object\s*>/gi,
  /<\s*embed\b[^>]*>/gi,
  /javascript\s*:/gi,
  /on\w+\s*=\s*["'][^"']*["']/gi,
  /on\w+\s*=\s*[^\s>]+/gi,
];

function containsXssPayload(value) {
  if (typeof value !== 'string') return false;
  return (
    /<\s*(script|iframe|object|embed|svg|img\s+[^>]*onerror)/i.test(value) ||
    /javascript\s*:/i.test(value) ||
    /\bon(error|load|click|mouseover|focus)\s*=/i.test(value)
  );
}

function sanitizeText(value, maxLen = 2000) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  for (const pattern of DANGEROUS_PATTERNS) {
    str = str.replace(pattern, '');
  }
  // Remove remaining raw HTML tags
  str = str.replace(/<[^>]*>/g, '');
  // Remove null bytes
  str = str.replace(/\0/g, '');
  return str.trim().slice(0, maxLen);
}

function isStrongPassword(password) {
  if (typeof password !== 'string') return false;
  if (password.length < 8 || password.length > 128) return false;
  const hasLower = /[a-zа-яё]/.test(password);
  const hasUpper = /[A-ZА-ЯЁ]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[^A-Za-zА-Яа-яЁё0-9]/.test(password);
  return hasLower && hasUpper && hasDigit && hasSpecial;
}

module.exports = {
  containsXssPayload,
  sanitizeText,
  isStrongPassword,
};
