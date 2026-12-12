import { InspiredPreview } from '@/components/inspired-preview';
import { siteAddress } from '@/lib/handle';
import type { InspiredSource } from '@/lib/inspired';

/**
 * The live page a new page starts from (#8, `like=`): its name, a small
 * picture of it on a phone, what comes across (its look only) and a way to
 * start blank instead.
 */
export function InspiredChoice({ source }: { source: InspiredSource }) {
  return (
    <section
      aria-labelledby="inspired-choice"
      data-testid="inspired-choice"
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex items-start gap-4 border"
    >
      <InspiredPreview source={source} width={96} height={170} />
      <div className="flex flex-col gap-2">
        <p className="text-lv-on-accent-soft bg-lv-accent-soft text-app-small m-0 self-start rounded-full px-3 py-1 font-semibold">
          Inspired by @{source.handle}
        </p>
        <h2 id="inspired-choice" className="text-app-heading m-0 font-semibold">
          You came from {source.name}&apos;s page
        </h2>
        <p className="text-lv-text-2 text-app-small m-0">
          Your page can start with the same colours, fonts and style as{' '}
          {siteAddress(source.handle)}, or fresh. Either way the sections you
          pick below start empty, for your own words and photos.
        </p>
      </div>
    </section>
  );
}
