import { redirect } from 'next/navigation';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ start?: string | string[] }>;
};

/**
 * The Brand tab's old address (#3). Everything it had is in the editor's
 * Design tab now, the logo included (#702, #865), so old links and
 * bookmarks go there; the editor checks who may open the page.
 */
export default async function BrandPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const start = (await searchParams).start === '1' ? '&start=1' : '';
  redirect(`/sites/${workspaceId}/edit?tab=design${start}`);
}
