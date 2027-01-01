/* What the player's page gives its script, and what the two say after that. */

export interface FilmLinks {
  /** The stream, or the sound file. */
  stream: string;
  poster: string | null;
  /** Seconds until both stop working. */
  left: number;
}

export interface FilmTrack {
  src: string;
  language: string;
  /** The language's own name. */
  name: string;
  /** A computer wrote it and nobody has read it yet. */
  automatic: boolean;
}

export interface FilmData {
  /** Sealed: who and which film. Goes back with everything that is said. */
  key: string;
  /** Something is kept of what they watch; not of the team's or a free look. */
  learner: boolean;
  sound: boolean;
  title: string;
  length: number | null;
  startAt: number;
  /** No further than this until all was seen. */
  holdAt: number | null;
  done: boolean;
  links: FilmLinks;
  tracks: FilmTrack[];
  chapters: { at: number; title: string }[];
  next: { title: string; href: string } | null;
  /** The lesson's own page, to open again. */
  lesson: string | null;
  /** The one origin that is told anything. */
  parent: string;
  /** Names this film and learner in this tab, and says nothing of either. */
  tag: string;
  accent: string | null;
  language: string | null;
  /** hls.js and its worker, for a browser that needs them. */
  hls: string;
  worker: string;
}

/** /start and /saw answer so; /renew answers `Renewed`. */
export interface Heard {
  session: string | null;
  goOn: boolean;
  done: boolean;
}
export interface Renewed {
  key: string;
  links: FilmLinks;
}
/** With a status: 403 no more, 410 open the lesson again, 429 and 503 later. */
export interface Refused {
  why: string;
}

/** All a lesson's page is ever told, to its exact origin. */
export type Told =
  | { from: 'levuche-player'; is: 'done' }
  | { from: 'levuche-player'; is: 'position'; seconds: number };
