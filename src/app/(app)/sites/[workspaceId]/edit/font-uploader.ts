import type { SiteFontFace } from '@levuche/ui';
import type { UploadFont } from './font-fields';

const UPLOAD_FAILED =
  'The font didn’t upload. Check your connection and try again.';

/**
 * Uploads a font for the Design tab (C11): the file as it is, to the
 * site's font route, which reads what kind of font it is, its name, weight
 * and style from its bytes (app#1146). A name, weight or style given here
 * changes what the file says.
 */
export function fontUploader(workspaceId: string): UploadFont {
  return async (file, font) => {
    const query = new URLSearchParams({
      licence: '1',
      ...(font.name?.trim() ? { name: font.name.trim() } : {}),
      ...(font.weight ? { weight: font.weight } : {}),
      ...(font.italic === undefined ? {} : { italic: font.italic ? '1' : '0' }),
    });
    try {
      const response = await fetch(`/api/sites/${workspaceId}/fonts?${query}`, {
        method: 'POST',
        body: file,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
      const answer = (await response.json()) as {
        ok?: SiteFontFace;
        error?: string;
      };
      return answer.ok
        ? { ok: answer.ok }
        : { error: answer.error ?? UPLOAD_FAILED };
    } catch {
      return { error: UPLOAD_FAILED };
    }
  };
}
