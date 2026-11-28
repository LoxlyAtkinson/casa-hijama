import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; }
}

export const bad = (message, code = 'INVALID_INPUT') => new HttpError(400, code, message);
export const denied = () => new HttpError(403, 'FORBIDDEN', 'This action is not allowed.');
export const unavailable = () => new HttpError(503, 'SERVICE_UNAVAILABLE', 'This service is temporarily unavailable. Please contact Casa Hijama on WhatsApp.');

export function json(response, status, data, extraHeaders = {}) {
  const text = JSON.stringify(data);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  }).end(text);
}

export async function body(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'JSON_REQUIRED', 'Send JSON to this endpoint.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32768) throw new HttpError(413, 'BODY_TOO_LARGE', 'The request is too large.');
    chunks.push(chunk);
  }
  let result;
  try { result = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw bad('The request could not be read.'); }
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw bad('The request must be a JSON object.');
  return result;
}

export function string(value, label, max = 180, required = true) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (required && !result) throw bad(`${label} is required.`);
  if (result.length > max) throw bad(`${label} is too long.`);
  return result;
}

export function email(value, required = false) {
  const result = string(value, 'Email', 180, required).toLowerCase();
  if (result && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw bad('Enter a valid email address.');
  return result || null;
}

export function phone(value) {
  const result = string(value, 'Phone number', 40);
  if (!/^[+\d][\d ()+-]{6,39}$/.test(result)) throw bad('Enter a valid phone number.');
  return result;
}

export function integer(value, label, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${label} is invalid.`);
  return n;
}

export function requestId(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw bad('Request ID is invalid.');
  return value.toLowerCase();
}

export function whatsapp(phoneNumber, message) {
  return `https://wa.me/${String(phoneNumber).replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}

export function hashToken(token) { return createHash('sha256').update(token).digest('hex'); }
export function randomToken() { return randomBytes(32).toString('hex'); }
export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex')}`;
}
export function verifyPassword(password, hash) {
  const parts = String(hash).split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const expected = Buffer.from(parts[2], 'hex');
    const actual = scryptSync(password, Buffer.from(parts[1], 'hex'), expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}

const attempts = new Map();
export function rateLimit(request, key, limit, windowMs) {
  const ip = String(request.headers['x-forwarded-for'] || request.socket.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  for (const [id, cap] of [[`${key}:client:${ip}`, limit], [`${key}:socket:${request.socket.remoteAddress || 'unknown'}`, limit * 12]]) {
    const current = attempts.get(id);
    if (!current || current.resetAt <= now) attempts.set(id, { count: 1, resetAt: now + windowMs });
    else {
      current.count += 1;
      if (current.count > cap) throw new HttpError(429, 'TOO_MANY_REQUESTS', 'Please wait a moment and try again.');
    }
  }
  if (attempts.size > 5000) for (const [entry, value] of attempts) if (value.resetAt <= now) attempts.delete(entry);
}

export function checkOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return;
  let parsed;
  try { parsed = new URL(origin); } catch { throw denied(); }
  const host = request.headers['x-forwarded-host'] || request.headers.host;
  if (parsed.host !== host || !['http:', 'https:'].includes(parsed.protocol)) throw denied();
}

export function cookie(request, name) {
  const header = request.headers.cookie || '';
  const pair = header.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  if (!pair) return null;
  try { return decodeURIComponent(pair.slice(name.length + 1)); }
  catch { return null; }
}
