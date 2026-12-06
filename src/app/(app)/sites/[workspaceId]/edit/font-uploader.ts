import type { SiteFontFace } from '@levuche/ui';
import type { UploadFont } from './font-fields';

const UPLOAD_FAILED =
  'The font didn’t upload. Check your connection and try again.';

/**
 * Uploads a font for the Design tab (C11): the file as it is, to the
 * site's font route, which reads what kind of font it is from its bytes.
 */
export function fontUploader(workspaceId: string): UploadFont {
  return async (file, font) => {
    const query = new URLSearchParams({
      name: font.name,
      weight: font.weight,
      ...(font.italic ? { italic: '1' } : {}),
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
