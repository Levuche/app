/*
 * Tells the Worker what was watched, one message at a time, and keeps it
 * while nobody hears: a lost connection, a database that is down, a page
 * that closes. Apart from the page, so it's tested on its own.
 */
import type { Heard } from './data.ts';
import { type Left, readLeft, Watched } from './logic.ts';

/** Null: nobody answered. */
export type Answer = { status: number; body: unknown } | null;
/** The tab's own memory; it may be forbidden. */
export interface Memory {
  get(name: string): string | null;
  set(name: string, text: string | null): void;
}

export interface TellerParts {
  send(path: 'start' | 'saw', body: object): Promise<Answer>;
  memory: Memory;
  now(): number;
  /** Others play in its place. */
  onStop(): void;
  onDone(): void;
  /** The pass is over or taken back: the lesson has to be opened again. */
  onOver(): void;
}

/** A place nobody spoke for in this long may be somebody else's by now. */
const PLACE_KEPT = 45_000;

export class Teller {
  key: string;
  readonly seen = new Watched();
  private readonly learner: boolean;
  private readonly name: string;
  private readonly parts: TellerParts;
  private session: string | null = null;
  private heardAt = 0;
  private done: boolean;
  private position = 0;
  private positionAt: number;
  private sending = false;
  private more = false;
  private over = false;

  constructor(
    film: { key: string; tag: string; learner: boolean; done: boolean },
    parts: TellerParts
  ) {
    this.key = film.key;
    this.learner = film.learner;
    this.name = `left:${film.tag}`;
    this.done = film.done;
    this.parts = parts;
    this.positionAt = parts.now();
  }

  /** What an earlier page of this tab couldn't tell. Answers where it was. */
  async leftover(): Promise<void> {
    const left = this.kept();
    if (!left) return;
    const answer = await this.parts.send('saw', {
      ...{ key: this.key, session: left.session, parts: left.parts },
      position: left.position,
      ago: Math.max(0, this.parts.now() - left.at) / 1000,
      leaving: true,
    });
    if (!answer || later(answer.status)) return;
    this.parts.memory.set(this.name, null);
    this.hear(answer, true);
  }
  kept(): Left | null {
    return this.learner ? readLeft(this.parts.memory.get(this.name)) : null;
  }

  at(position: number) {
    this.position = position;
    this.positionAt = this.parts.now();
  }

  /** Play was pressed: it takes a place, or keeps the one it has. */
  async play(): Promise<void> {
    if (!this.learner || this.over) return;
    if (this.session && this.parts.now() - this.heardAt < PLACE_KEPT) return;
    await this.tell({ start: true });
  }

  /** It goes on, was paused, or is over (`leaving`). */
  async tell({
    start = false,
    leaving = false,
  }: { start?: boolean; leaving?: boolean } = {}): Promise<void> {
    if (this.over) return;
    if (leaving) {
      this.keep();
      // Its place is given back: the next Play asks for one again.
      this.heardAt = 0;
    }
    // The one on its way is never told twice, but a page that closes can't wait.
    if (this.sending && !leaving) {
      this.more = true;
      return;
    }
    // A place before the first message. Closing one that never had any: nothing.
    const begins = this.learner && (start || !this.session);
    if (begins && leaving) return;
    const busy = this.sending;
    const parts = busy ? this.seen.waiting : this.begin(begins);
    this.sending = true;
    const answer = await this.parts.send(begins ? 'start' : 'saw', {
      ...{ key: this.key, session: this.session, parts },
      position: this.position,
      ago: Math.max(0, this.parts.now() - this.positionAt) / 1000,
      ...{ leaving, done: this.done },
    });
    if (busy) return;
    this.sending = false;
    const lost =
      !answer || later(answer.status) || (answer.status === 409 && !begins);
    if (lost) this.seen.failed();
    else this.seen.heard();
    if (answer?.status === 409) this.session = null;
    if (!lost && answer) this.hear(answer, leaving);
    const more = this.more || (!lost && this.seen.waiting.length > 0 && begins);
    this.more = false;
    // Told at once: what waited for this answer, and a place that was lost.
    if (!leaving && !this.over && (answer?.status === 409 || (more && !lost)))
      await this.tell();
  }

  /** With a place already, what was watched goes to it, not to a new one. */
  private begin(begins: boolean) {
    return begins && this.session ? [] : this.seen.take();
  }

  private hear({ status, body }: NonNullable<Answer>, leaving: boolean) {
    if (status === 410 || status === 403) {
      this.over = true;
      this.parts.memory.set(this.name, null);
      this.parts.onOver();
      return;
    }
    if (status !== 200) return;
    const heard = body as Heard;
    if (!this.seen.all().length) this.parts.memory.set(this.name, null);
    if (heard.done && !this.done) {
      this.done = true;
      this.parts.onDone();
    }
    if (leaving) return;
    this.heardAt = this.parts.now();
    if (heard.session) this.session = heard.session;
    if (!heard.goOn) {
      this.heardAt = 0;
      this.parts.onStop();
    }
  }

  /** For the next page of this tab, in case nobody hears this one any more. */
  private keep() {
    const parts = this.seen.all();
    if (!this.learner || !this.session || !parts.length) return;
    const left: Left = {
      session: this.session,
      parts,
      position: this.position,
      at: this.positionAt,
    };
    this.parts.memory.set(this.name, JSON.stringify(left));
  }
}

const later = (status: number) => status === 429 || status >= 500;
