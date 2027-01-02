/*
 * How the routes for files in lessons say yes and no.
 */
import type { MediaRefusal, MediaRefused } from './media-view.ts';

const STATUS: Partial<Record<MediaRefusal, number>> = {
  off: 404,
  gone: 404,
  'not-allowed': 403,
  busy: 429,
  'not-set-up': 503,
  'try-again': 503,
  'in-use': 409,
  'not-ready': 409,
};

export const mediaJson = (body: { ok: true } | MediaRefused): Response =>
  Response.json(body, {
    status: body.ok ? 200 : (STATUS[body.reason] ?? 422),
    headers: { 'Cache-Control': 'no-store' },
  });
