import type { SiteFontFace } from '@levuche/ui';
import type { UploadFont } from './font-fields';

const UPLOAD_FAILED =
  'The font didn’t upload. Check your connection and try again.';

/** How long the editor waits for a font to be checked, at most. */
const CHECK_SECONDS = 120;

type Answer = {
  status?: 'waiting' | 'checking' | 'done' | 'refused';
  face?: SiteFontFace;
  error?: string;
};

const read = async (response: Response): Promise<Answer> =>
  ((await response.json().catch(() => ({}))) as Answer) ?? {};

/**
 * Uploads a font for the Design tab (C11, app#1144): asks the site's
 * uploads route for an address, sends the file as it is straight there
 * (R2, or the app's own address), then waits while it's checked. The file's
 * name, weight and style are read from its bytes (app#1146); a name, weight
 * or style given here changes what the file says.
 */
export function fontUploader(workspaceId: string): UploadFont {
  return async (file, font) => {
    try {
      const started = await fetch(`/api/sites/${workspaceId}/fonts/uploads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bytes: file.size,
          licence: true,
          ...(font.name?.trim() ? { name: font.name.trim() } : {}),
          ...(font.weight ? { weight: font.weight } : {}),
          ...(font.italic === undefined ? {} : { italic: font.italic }),
        }),
      });
      const start = (await started.json()) as {
        url?: string;
        finish?: string;
        error?: string;
      };
      if (!start.url || !start.finish)
        return { error: start.error ?? UPLOAD_FAILED };
      const sent = await fetch(start.url, { method: 'PUT', body: file });
      if (!sent.ok) return { error: (await read(sent)).error ?? UPLOAD_FAILED };
      let answer = await read(await fetch(start.finish, { method: 'POST' }));
      const until = Date.now() + CHECK_SECONDS * 1000;
      for (
        let wait = 500;
        (answer.status === 'waiting' || answer.status === 'checking') &&
        Date.now() < until;
        wait = Math.min(wait * 2, 4000)
      ) {
        await new Promise((done) => setTimeout(done, wait));
        answer = await read(await fetch(start.finish));
      }
      if (answer.status === 'done' && answer.face) return { ok: answer.face };
      return { error: answer.error ?? UPLOAD_FAILED };
    } catch {
      return { error: UPLOAD_FAILED };
    }
  };
}
