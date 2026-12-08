import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { NextResponse } from 'next/server';
import { removeShowcase } from '@/lib/showcase-store';
import { database } from '@/lib/sites';

/**
 * "Remove this page" on a showcase's banner (#569): anyone with a working
 * share link takes it down at once, and its account isn't made a showcase
 * again. Then a page that says it's gone.
 */
export async function POST(request: Request) {
  const refused = refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const form = await request.formData();
  await removeShowcase(await database(), String(form.get('token') ?? ''));
  return NextResponse.redirect(
    new URL('/showcase/removed', new URL(request.url)),
    303
  );
}
