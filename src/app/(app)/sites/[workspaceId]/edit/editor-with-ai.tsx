'use client';

import { createContext, type ReactNode, useContext, useState } from 'react';
import { AskAi } from './ask-ai';
import { FreshEditor } from './fresh-editor';

const AfterAi = createContext(false);

/**
 * Whether the editor was drawn again because the AI changed the page: on a
 * phone it then opens on the page itself, not on its list of sections.
 */
export const useAfterAi = () => useContext(AfterAi);

/**
 * The editor with the built-in AI's box above it, for someone who may ask
 * it (aiOpenFor). While the AI works the editor can't be changed, so neither
 * writes over the other; when it's done the editor is drawn afresh from what
 * it saved.
 */
export function EditorWithAi({
  ask,
  rendered,
  children,
}: {
  /** The page the box works on; left out, there is no box. */
  ask?: { workspaceId: string; pageId: string };
  rendered: string;
  children: ReactNode;
}) {
  const [working, setWorking] = useState(false);
  /** How many times the AI, or its Undo, has changed the page here. */
  const [changed, setChanged] = useState(0);
  return (
    <>
      {ask ? (
        <AskAi
          {...ask}
          onWorking={setWorking}
          onChanged={() => setChanged((times) => times + 1)}
        />
      ) : null}
      <AfterAi.Provider value={changed > 0}>
        <FreshEditor rendered={rendered} held={working} changed={changed}>
          {children}
        </FreshEditor>
      </AfterAi.Provider>
    </>
  );
}
