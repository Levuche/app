/*
 * Files as a browser hands them over: dropped, folders with all in them, or
 * chosen in its picker. Each with its path from the folder that was dropped.
 */
export interface Dropped {
  path: string;
  type: string;
  file: File;
}

/** The parts of the browser's own file entries that are used here. */
interface Entry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
}
interface FileEntry extends Entry {
  file(done: (file: File) => void, fail: () => void): void;
}
interface FolderEntry extends Entry {
  createReader(): {
    readEntries(done: (entries: Entry[]) => void, fail: () => void): void;
  };
}

/** More than any course: a whole disk dropped by mistake stops here. */
const FILES_MAX = 5000;

export async function filesDropped(data: DataTransfer): Promise<Dropped[]> {
  // Read at once: the browser empties the list when this function waits.
  const entries = [...data.items].flatMap((item): Entry[] => {
    const entry = item.webkitGetAsEntry?.() as Entry | null | undefined;
    return entry ? [entry] : [];
  });
  if (!entries.length) return filesOfInput([...data.files]);
  const found: Dropped[] = [];
  const walk = async (entry: Entry, above: string): Promise<void> => {
    if (found.length >= FILES_MAX) return;
    const path = `${above}${entry.name}`;
    if (entry.isFile) {
      const file = await new Promise<File | null>((done) =>
        (entry as FileEntry).file(done, () => done(null))
      );
      if (file) found.push({ path, type: file.type, file });
      return;
    }
    if (!entry.isDirectory) return;
    const reader = (entry as FolderEntry).createReader();
    // A folder is handed over a hundred at a time.
    for (;;) {
      const some = await new Promise<Entry[]>((done) =>
        reader.readEntries(done, () => done([]))
      );
      if (!some.length) return;
      for (const one of some) await walk(one, `${path}/`);
    }
  };
  for (const entry of entries) await walk(entry, '');
  return found;
}

export const filesOfInput = (files: readonly File[]): Dropped[] =>
  files.slice(0, FILES_MAX).map((file) => ({
    path: file.webkitRelativePath || file.name,
    type: file.type,
    file,
  }));
