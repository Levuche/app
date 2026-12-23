import { ScreenLoading } from '@/components/screen-loading';

/**
 * Each of a page's screens while it loads, inside the shell. The layout
 * above has already said whether the page is theirs to open, so a page that
 * isn't still answers 404 and never shows this.
 */
export default function Loading() {
  return <ScreenLoading />;
}
