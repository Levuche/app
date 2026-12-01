import { redirect } from 'next/navigation';

type Props = { params: Promise<{ workspaceId: string }> };

/**
 * Policies moved into Settings (#25). The old address still works, for
 * links in help pages, emails and bookmarks.
 */
export default async function PoliciesPage({ params }: Props) {
  const { workspaceId } = await params;
  redirect(`/sites/${workspaceId}/settings?open=policies#policies`);
}
