import { createContext } from 'react';

/**
 * A line the editor shows under one setting, by its path ("space",
 * "links.0.titleStyle"): a note when the setting won't do what a creator
 * expects here, a warning, or a problem to fix. Shared by every section
 * check that speaks beside a setting (#755, and the style checks after it).
 */
export type SettingNoteText = {
  text: string;
  tone: 'note' | 'warning' | 'problem';
};

export type NoteFor = (path: string) => SettingNoteText | null;

const none: NoteFor = () => null;

export const SettingNote = createContext<NoteFor>(none);
