import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ControlsGallery } from './controls-gallery';

export const metadata: Metadata = { title: 'Controls' };

/*
 * Every shared control in every state (app#840), for the end-to-end tests
 * and the redesign's pictures. Only in builds with CONTROLS_GALLERY=1 (the
 * test build, e2e/e2e.env); everywhere else this address doesn't exist.
 * It shows made-up words only and saves nothing.
 */
export default function ControlsPage() {
  if (process.env.CONTROLS_GALLERY !== '1') notFound();
  return <ControlsGallery />;
}
