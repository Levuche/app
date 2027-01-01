/*
 * Files on their way into their lessons (docs/COURSES.md, "The builder"):
 * two at a time, each sent, then put into its lesson. A file that is here but
 * isn't in its lesson yet is only put in again, never sent twice. Sending and
 * putting in are handed in, so a test needs no browser.
 */
export type UploadState = 'waiting' | 'sending' | 'done' | 'failed';

export interface Upload<File, Job = unknown> {
  id: number;
  name: string;
  file: File;
  /** What it's for, as it was handed in. */
  job?: Job;
  state: UploadState;
  /** 0 to 100. */
  percent: number;
  /** Why it failed, for the creator. */
  words: string | null;
}
export type Sent<Media> =
  { ok: true; media: Media } | { ok: false; words: string };

const AT_ONCE = 2;

export function uploadQueue<File, Job, Media>({
  send,
  place,
  onChange,
  failedWords,
}: {
  send: (
    file: File,
    job: Job,
    onPercent: (percent: number) => void,
    signal: AbortSignal
  ) => Promise<Sent<Media>>;
  /** Puts it where it belongs; words when that couldn't be done. */
  place: (media: Media, job: Job) => Promise<string | null>;
  onChange: (all: readonly Upload<File, Job>[]) => void;
  /** For something that threw instead of answering. */
  failedWords: string;
}) {
  type One = Upload<File, Job> & {
    job: Job;
    media?: Media;
    stop?: AbortController;
  };
  let all: One[] = [];
  let next = 1;

  const show = () =>
    onChange(
      all.map(({ id, name, file, job, state, percent, words }) => ({
        id,
        name,
        file,
        job,
        state,
        percent,
        words,
      }))
    );
  const set = (id: number, patch: Partial<One>) => {
    all = all.map((one) => (one.id === id ? { ...one, ...patch } : one));
    show();
  };

  async function run(one: One) {
    const stop = new AbortController();
    set(one.id, { state: 'sending', words: null, stop });
    let words: string | null = null;
    try {
      let media = one.media;
      if (media === undefined) {
        const answer = await send(
          one.file,
          one.job,
          (percent) => set(one.id, { percent }),
          stop.signal
        );
        if (answer.ok) {
          media = answer.media;
          set(one.id, { media, percent: 100 });
        } else words = answer.words;
      }
      if (media !== undefined) words = await place(media, one.job);
    } catch {
      words = failedWords;
    }
    // Taken off the list meanwhile.
    if (all.some((other) => other.id === one.id))
      set(one.id, { state: words === null ? 'done' : 'failed', words });
    fill();
  }
  function fill() {
    while (all.filter((one) => one.state === 'sending').length < AT_ONCE) {
      const waiting = all.find((one) => one.state === 'waiting');
      if (!waiting) return;
      void run(waiting);
    }
  }

  return {
    add(files: readonly { file: File; name: string; job: Job }[]) {
      // The last batch is all here: its lines have said what they had to.
      if (all.every((one) => one.state === 'done')) all = [];
      all = [
        ...all,
        ...files.map(({ file, name, job }): One => ({
          id: next++,
          name,
          file,
          job,
          state: 'waiting',
          percent: 0,
          words: null,
        })),
      ];
      show();
      fill();
    },
    again(id: number) {
      if (all.find((one) => one.id === id)?.state !== 'failed') return;
      set(id, { state: 'waiting', words: null });
      fill();
    },
    /** Stops one and takes it off the list. */
    stop(id: number) {
      const one = all.find((other) => other.id === id);
      all = all.filter((other) => other.id !== id);
      show();
      one?.stop?.abort();
      fill();
    },
    clear() {
      all = all.filter(
        (one) => one.state === 'waiting' || one.state === 'sending'
      );
      show();
    },
    busy: () =>
      all.some((one) => one.state === 'waiting' || one.state === 'sending'),
  };
}
