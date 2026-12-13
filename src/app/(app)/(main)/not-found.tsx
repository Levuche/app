import { ButtonLink, ScreenState } from '@/components/app-ui';

/**
 * A screen away from a page that isn't there, inside the app shell
 * (app#842), in the words of the app's own "Page not found".
 */
export default function MainNotFound() {
  return (
    <ScreenState
      kind="no-results"
      title="Page not found"
      actions={<ButtonLink href="/">Go to your dashboard</ButtonLink>}
    >
      <p className="m-0">That page isn’t here. It may have moved.</p>
    </ScreenState>
  );
}
