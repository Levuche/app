import { redirect } from 'next/navigation';

type Props = { params: Promise<{ workspaceId: string }> };

/**
 * New policy moved into the Your policies row of Settings, where each
 * policy is written or linked in place. The old address still works, for
 * links in help pages, emails and bookmarks.
 */
export default async function NewPolicyPage({ params }: Props) {
  const { workspaceId } = await params;
  redirect(`/sites/${workspaceId}/settings?open=policies#policies`);
}
