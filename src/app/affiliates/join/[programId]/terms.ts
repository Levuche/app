import { buildbase } from '@/lib/buildbase-config';
import {
  FAN_TERMS_DOC_PATH,
  fanAgreements,
  fanTermsVersions,
} from '@/lib/selling/affiliate-terms';
import {
  sellerTermsDoc,
  type ShownTerms,
  shownTerms,
} from '@/lib/selling/seller-terms-text';
import { agreementsSkipped } from '@/lib/selling/switches';
import { database } from '@/lib/sites';

/** The fans' terms as published now, checked against their hash. */
export async function fanTermsNow(): Promise<ShownTerms> {
  const versions = fanTermsVersions(process.env);
  if (!versions.length) return shownTerms(null, versions);
  return shownTerms(
    await sellerTermsDoc({
      serverUrl: buildbase.serverUrl,
      token: process.env.BUILDBASE_API_TOKEN,
      path: FAN_TERMS_DOC_PATH,
    })(),
    versions
  );
}

/**
 * What this person sees before joining: `agreed` once they agreed for this
 * program, the terms to agree to, or null when none can be shown (none
 * published, or not as published), so nothing can be joined. Dev's
 * SELLING_SKIP_AGREEMENTS counts them as agreed. Nobody signed in (null)
 * has agreed yet, so they get the terms as anyone reads them.
 */
export async function fanTermsFor(
  userId: string | null,
  programId: string
): Promise<'agreed' | Extract<ShownTerms, { state: 'ready' }> | null> {
  if (agreementsSkipped(process.env)) return 'agreed';
  try {
    if (
      userId &&
      (await fanAgreements(await database()).agreed(
        userId,
        programId,
        fanTermsVersions(process.env)
      ))
    )
      return 'agreed';
    const terms = await fanTermsNow();
    return terms.state === 'ready' ? terms : null;
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'The fans’ terms could not be shown',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return null;
  }
}
