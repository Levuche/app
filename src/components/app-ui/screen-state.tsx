import type { ReactNode } from 'react';
import { Card } from './card';
import { EmptyState, type EmptyKind } from './empty-state';

/**
 * A whole screen's state inside the app shell (app#842): not found, no
 * longer on the team, something went wrong. The shell stays, so the menu
 * still leads everywhere; the screen is one card with the words and one
 * way on.
 */
export function ScreenState({
  kind,
  title,
  children,
  actions,
  reference,
}: {
  kind: EmptyKind;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  reference?: string;
}) {
  return (
    <main
      data-screen-state={kind}
      className="max-w-app-content mx-auto flex w-full flex-1 flex-col p-4 md:p-6"
    >
      <Card className="py-6">
        <EmptyState
          kind={kind}
          title={title}
          actions={actions}
          reference={reference}
          headingLevel={1}
        >
          {children}
        </EmptyState>
      </Card>
    </main>
  );
}
