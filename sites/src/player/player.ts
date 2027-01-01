/*
 * The lesson player's page (docs/COURSES.md, "The player"): draws the
 * controls, plays the film and tells what was watched (teller.ts). What can
 * be worked out without a page is in logic.ts. Runs on play.levuche.page
 * only, under rules that let it load nothing but the film.
 */
import { PLAYER_WORDS as WORDS } from '../../../src/lib/player-copy.ts';
import type { FilmData, FilmLinks, Renewed, Told } from './data.ts';
import { icon, type IconName } from './icons.ts';
import {
  actOf,
  captionsFor,
  chapterAt,
  clockOf,
  colourOn,
  jumpTo,
  qualities,
  readSpeed,
  renewAfter,
  speedFrom,
  SPEEDS,
  spoken,
  TELL_EVERY,
  waitFor,
  wayToPlay,
} from './logic.ts';
import { type Answer, type Memory, Teller } from './teller.ts';

/** As much of hls.js as is used here. */
interface Hls {
  levels: { height?: number; bitrate?: number }[];
  nextLevel: number;
  subtitleTrack: number;
  subtitleDisplay: boolean;
  loadSource(address: string): void;
  attachMedia(media: HTMLMediaElement): void;
  recoverMediaError(): void;
  destroy(): void;
  on(
    event: string,
    hear: (
      event: string,
      data: {
        fatal?: boolean;
        type?: string;
        response?: { code?: number };
      }
    ) => void
  ): void;
}
interface HlsMaker {
  new (settings: object): Hls;
  isSupported(): boolean;
}
/** What only Safari has. */
interface AppleVideo extends HTMLVideoElement {
  webkitEnterFullscreen?(): void;
  webkitSetPresentationMode?(mode: string): void;
  webkitPresentationMode?: string;
}

/** The tab's own memory, gone with the tab. A browser may forbid it. */
function tabMemory(): Memory {
  return {
    get(name) {
      try {
        return sessionStorage.getItem(name);
      } catch {
        return null;
      }
    },
    set(name, text) {
      try {
        if (text === null) sessionStorage.removeItem(name);
        else sessionStorage.setItem(name, text);
      } catch {
        // Then it isn't remembered.
      }
    },
  };
}

function make<Name extends keyof HTMLElementTagNameMap>(
  name: Name,
  attributes: Record<string, string> = {},
  ...inside: (Node | string)[]
): HTMLElementTagNameMap[Name] {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(attributes))
    element.setAttribute(key, value);
  element.append(...inside);
  return element;
}

const button = (shows: IconName, label: string, press: () => void) => {
  const made = make(
    'button',
    { type: 'button', 'aria-label': label, title: label },
    icon(shows)
  );
  made.addEventListener('click', press);
  return {
    element: made,
    set(next: IconName, words: string) {
      if (made.getAttribute('aria-label') === words) return;
      made.replaceChildren(icon(next));
      made.setAttribute('aria-label', words);
      made.title = words;
    },
  };
};

const picker = (
  label: string,
  options: { value: string; label: string }[],
  change: (value: string) => void
) => {
  const select = make(
    'select',
    {},
    ...options.map((one) => make('option', { value: one.value }, one.label))
  );
  select.addEventListener('change', () => change(select.value));
  return { select, line: make('label', {}, make('span', {}, label), select) };
};

function play(main: HTMLElement, film: FilmData) {
  const base = location.pathname.replace(/\/v\/.*$/, '');
  const memory = tabMemory();
  const media: HTMLMediaElement = make(film.sound ? 'audio' : 'video', {
    preload: 'none',
    playsinline: '',
    ...(film.links.poster ? { poster: film.links.poster } : {}),
  });
  const video = media as AppleVideo;

  /* ------------------------------------------------- what is going on */

  let links: FilmLinks = film.links;
  let linksEnd = Date.now() + links.left * 1000;
  let hls: Hls | null = null;
  /** Set once Play was pressed; before that only the picture is loaded. */
  let begun = false;
  /** Somebody wants it to play, whatever it waits for. */
  let wanted = false;
  let length = film.length ?? 0;
  let holdAt = film.holdAt;
  /** Where it is while no film is loaded. */
  let place = film.startAt;
  let tries = 0;
  let recovered = 0;
  let over = false;
  let speed = readSpeed(memory.get('speed'));
  let renewal = 0;
  let retry = 0;
  let fading = 0;
  let dragging = false;

  const post = async (path: string, body: object): Promise<Answer> => {
    try {
      const answer = await fetch(`${base}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'omit',
        // A page that closes still says its last word.
        keepalive: true,
      });
      return {
        status: answer.status,
        body: await answer.json().catch(() => null),
      };
    } catch {
      return null;
    }
  };
  const tellParent = (message: Told) => {
    if (window.parent !== window)
      window.parent.postMessage(message, film.parent);
  };
  const teller = new Teller(film, {
    send: post,
    memory,
    now: () => Date.now(),
    onStop() {
      stop();
      cover({
        title: WORDS.elsewhere,
        note: WORDS.elsewhereNote,
        press: { words: WORDS.watchHere, go: start },
      });
    },
    onDone: () => tellParent({ from: 'levuche-player', is: 'done' }),
    onOver: ended,
  });

  /* -------------------------------------------------------- the page */

  const captionLine = make('div', { class: 'captions', 'aria-hidden': 'true' });
  const note = make('p', { class: 'note', role: 'status' });
  const front = make('div', { class: 'cover', hidden: '' });
  const wheel = make('div', { class: 'wheel', hidden: '' });

  const big = button('play', WORDS.play, toggle);
  big.element.className = 'big';
  const playing = button('play', WORDS.play, toggle);
  const back = button('back', WORDS.back, () => jumpBy(-10));
  const forward = button('forward', WORDS.forward, () => jumpBy(10));
  const sound = button('sound', WORDS.mute, mute);
  const captionsOn = button('captions', WORDS.captions, () => captions());
  const settings = button('settings', WORDS.settings, () => panel());
  const small = button('window', WORDS.smallWindow, smallWindow);
  const full = button('full', WORDS.fullScreen, fullScreen);

  const seek = make('input', {
    ...{ type: 'range', class: 'seek', min: '0', step: '0.1', value: '0' },
    'aria-label': WORDS.place,
  });
  const tip = make('output', {
    class: 'tip',
    hidden: '',
    'aria-hidden': 'true',
  });
  const marks = make('div', { class: 'marks', 'aria-hidden': 'true' });
  const volume = make('input', {
    ...{ type: 'range', class: 'volume', min: '0', max: '1', step: '0.05' },
    'aria-label': WORDS.volume,
  });
  const time = make('span', { class: 'time' });

  const speeds = picker(
    WORDS.speed,
    SPEEDS.map((one) => ({
      value: `${one}`,
      label: one === 1 ? WORDS.normalSpeed : `${one}×`,
    })),
    (value) => setSpeed(Number(value))
  );
  const quality = picker(WORDS.quality, [], (value) => {
    if (hls) hls.nextLevel = Number(value);
  });
  quality.line.hidden = true;
  const words = picker(
    WORDS.captions,
    [
      { value: '-1', label: WORDS.noCaptions },
      ...film.tracks.map((one, at) => ({
        value: `${at}`,
        label: one.automatic ? `${one.name} (${WORDS.automatic})` : one.name,
      })),
    ],
    (value) => captions(Number(value))
  );
  words.line.hidden = !film.tracks.length;
  const chapters = picker(
    WORDS.chapters,
    [
      { value: '', label: WORDS.pickChapter },
      ...film.chapters.map((one) => ({
        value: `${one.at}`,
        label: `${clockOf(one.at, length)}  ${one.title}`,
      })),
    ],
    (value) => {
      if (value) jump(Number(value));
      chapters.select.value = '';
    }
  );
  chapters.line.hidden = !film.chapters.length;
  const menu = make(
    'div',
    {
      ...{ class: 'panel', role: 'group', hidden: '' },
      'aria-label': WORDS.settings,
    },
    speeds.line,
    quality.line,
    words.line,
    chapters.line,
    make('p', {}, WORDS.keys)
  );
  settings.element.setAttribute('aria-expanded', 'false');
  captionsOn.element.setAttribute('aria-pressed', 'false');
  captionsOn.element.hidden = !film.tracks.length;

  const bar = make(
    'div',
    { class: 'bar' },
    make('div', { class: 'line' }, seek, marks, tip),
    make(
      'div',
      { class: 'row' },
      playing.element,
      back.element,
      forward.element,
      sound.element,
      volume,
      time,
      make('span', { class: 'gap' }),
      captionsOn.element,
      settings.element,
      small.element,
      full.element
    )
  );
  main.replaceChildren();
  main.append(media, captionLine, wheel, big.element, front, menu, bar, note);
  main.classList.add('player', film.sound ? 'sounds' : 'films');
  main.setAttribute('role', 'region');
  main.setAttribute('aria-label', film.title || WORDS.player);
  if (film.sound) main.prepend(make('p', { class: 'name' }, film.title));
  colours();

  /* ------------------------------------------------- playing the film */

  const browser = wayToPlay({
    sound: film.sound,
    apple: navigator.vendor.startsWith('Apple'),
    plays: media.canPlayType('application/vnd.apple.mpegurl') !== '',
    takesParts: 'MediaSource' in window || 'ManagedMediaSource' in window,
  });
  const maker: Promise<HlsMaker | null> | null =
    browser === 'hls' ? loadHls(film.hls) : null;

  /** Loads it from a place, and plays it when somebody wants it to. */
  async function load(from: number) {
    place = from;
    if (browser === 'none') return cannot();
    if (!maker) {
      media.src = links.stream;
      media.addEventListener(
        'loadedmetadata',
        () => {
          if (from > 0) media.currentTime = from;
        },
        { once: true }
      );
    } else {
      const Maker = await maker;
      if (!Maker) return lost();
      if (!Maker.isSupported()) return cannot();
      hls?.destroy();
      const player = new Maker({
        startPosition: from,
        workerPath: film.worker,
        capLevelToPlayerSize: true,
        backBufferLength: 60,
        // The captions are ours, not the ones in the stream.
        renderTextTracksNatively: false,
      });
      hls = player;
      player.on('hlsError', (_, data) => {
        if (!data.fatal || player !== hls) return;
        if (data.type === 'mediaError' && Date.now() - recovered > 10_000) {
          recovered = Date.now();
          player.recoverMediaError();
        } else if (data.type === 'networkError') lost();
        else cannot();
      });
      player.on('hlsManifestParsed', () => {
        player.subtitleDisplay = false;
        player.subtitleTrack = -1;
        const all = qualities(player.levels);
        quality.select.replaceChildren(
          make('option', { value: '-1' }, WORDS.automaticQuality),
          ...all.map((one) =>
            make('option', { value: `${one.level}` }, one.label)
          )
        );
        quality.line.hidden = !all.length;
      });
      player.loadSource(links.stream);
      player.attachMedia(media);
    }
    media.defaultPlaybackRate = speed;
    media.playbackRate = speed;
    if (wanted)
      media.play().catch((error: unknown) => {
        // The browser wants another press; anything else is told of by `error`.
        if (error instanceof DOMException && error.name === 'NotAllowedError')
          stop();
      });
  }

  function start() {
    if (over) return;
    wanted = true;
    uncover();
    if (media.ended) place = 0;
    const from = media.ended ? 0 : now();
    void teller.play();
    if (!begun || Date.now() > linksEnd || media.error) {
      const fresh = begun || Date.now() > linksEnd;
      begun = true;
      loading(true);
      if (fresh) void renew(from);
      else void load(from);
      return;
    }
    if (media.ended) media.currentTime = 0;
    void media.play().catch(() => undefined);
  }

  function stop() {
    wanted = false;
    media.pause();
    loading(false);
    draw();
  }

  function toggle() {
    if (wanted && !media.ended) stop();
    else start();
  }

  const now = () =>
    begun && media.readyState > 0 && !media.ended ? media.currentTime : place;

  function jump(to: number) {
    if (!length || over) return;
    const { time: at, held } = jumpTo(to, { length, holdAt });
    if (held) say(WORDS.noSkipping);
    place = at;
    // Left from here, it goes on from here.
    teller.at(at);
    if (begun && media.readyState > 0) media.currentTime = at;
    if (media.ended || !front.hidden) uncover();
    draw();
  }
  const jumpBy = (seconds: number) => jump(now() + seconds);

  /* ------------------------------------ a new address, and no connection */

  /** Asks for a new address, and who may still watch with it. */
  async function renew(from = now()) {
    clearTimeout(renewal);
    clearTimeout(retry);
    const answer = await post('renew', { key: teller.key });
    if (over) return;
    if (answer?.status === 403 || answer?.status === 410) return ended();
    if (answer?.status !== 200) {
      // It may still play for a while: only then ask again quietly.
      if (begun && !media.error && !tries && Date.now() < linksEnd - 60_000)
        renewal = window.setTimeout(() => void renew(), 60_000);
      else lost();
      return;
    }
    const fresh = answer.body as Renewed;
    teller.key = fresh.key;
    links = fresh.links;
    linksEnd = Date.now() + links.left * 1000;
    renewLater();
    hideNote();
    if (begun) void load(from);
  }
  function renewLater() {
    clearTimeout(renewal);
    renewal = window.setTimeout(() => {
      // Nobody watches: the next press of Play asks.
      if (wanted) void renew();
      else linksEnd = 0;
    }, renewAfter(links.left));
  }

  /** The film stopped coming. It tries again by itself, slower each time. */
  function lost() {
    if (over) return;
    place = now();
    if (tries > 0 || !navigator.onLine) say(WORDS.offline, true);
    loading(wanted);
    clearTimeout(retry);
    retry = window.setTimeout(() => void renew(place), waitFor(tries));
    tries += 1;
  }

  function cannot() {
    stop();
    cover({ title: WORDS.cantPlay });
  }

  /** They may not see it any more, or the page is too old. */
  function ended() {
    over = true;
    stop();
    clearTimeout(renewal);
    clearTimeout(retry);
    hls?.destroy();
    hls = null;
    media.removeAttribute('src');
    cover({
      title: WORDS.over,
      link: film.lesson ? { words: WORDS.openLesson, to: film.lesson } : null,
    });
  }

  /* ------------------------------------------------- what people press */

  function setSpeed(to: number) {
    speed = to;
    media.defaultPlaybackRate = to;
    media.playbackRate = to;
    speeds.select.value = `${to}`;
    memory.set('speed', `${to}`);
  }
  function mute() {
    media.muted = !media.muted;
    if (!media.muted && media.volume === 0) media.volume = 0.5;
  }
  function setVolume(to: number) {
    media.volume = Math.min(1, Math.max(0, to));
    media.muted = media.volume === 0;
  }

  const first = captionsFor(film.tracks, {
    kept: memory.get('captions'),
    language: film.language,
  });
  let shown = -1;
  /** Shows these, or with none named turns them on and off. */
  function captions(at = shown < 0 ? first.first : -1) {
    shown = film.tracks[at] ? at : -1;
    for (const [n, { track }] of tracks.entries())
      track.mode = n === shown ? 'hidden' : 'disabled';
    const chosen = film.tracks[shown];
    memory.set('captions', chosen?.language ?? 'off');
    words.select.value = `${shown}`;
    captionsOn.element.setAttribute('aria-pressed', `${shown >= 0}`);
    if (chosen?.automatic) say(WORDS.automaticNote);
    drawCaption();
  }
  function drawCaption() {
    const cues = tracks[shown]?.track.activeCues;
    captionLine.replaceChildren(
      ...Array.from(cues ?? [], (cue) =>
        make('span', {}, (cue as VTTCue).getCueAsHTML().textContent ?? '')
      )
    );
  }

  function panel(open = menu.hidden) {
    menu.hidden = !open;
    settings.element.setAttribute('aria-expanded', `${open}`);
    if (open) speeds.select.focus();
    else if (menu.contains(document.activeElement)) settings.element.focus();
    awake();
  }

  function fullScreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (main.requestFullscreen)
      void main.requestFullscreen().catch(() => undefined);
    else video.webkitEnterFullscreen?.();
  }
  async function smallWindow() {
    try {
      if (document.pictureInPictureElement)
        await document.exitPictureInPicture();
      else if (document.pictureInPictureEnabled)
        await video.requestPictureInPicture();
      else
        video.webkitSetPresentationMode?.(
          video.webkitPresentationMode === 'picture-in-picture'
            ? 'inline'
            : 'picture-in-picture'
        );
    } catch {
      // Not before it plays, or the browser says no.
    }
  }

  main.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const on = event.target as HTMLElement;
    if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      return panel(false);
    }
    awake();
    if (on.matches('select')) return;
    // A button's own key presses it.
    if (on.matches('button, a') && event.key === ' ') return;
    if (on === volume && /^(Arrow|Home|End|Page)/.test(event.key)) return;
    const act = actOf(event.key);
    if (!act || over) return;
    event.preventDefault();
    if (act.t === 'play') toggle();
    else if (act.t === 'by') jumpBy(act.seconds);
    else if (act.t === 'share') jump(act.of * length);
    else if (act.t === 'volume') setVolume(media.volume + act.by);
    else if (act.t === 'speed') {
      setSpeed(speedFrom(speed, act.by));
      say(`${WORDS.speed}: ${speed}×`);
    } else if (act.t === 'mute') mute();
    else if (act.t === 'captions') {
      if (film.tracks.length) captions();
    } else if (!film.sound) {
      if (act.t === 'full') fullScreen();
      else void smallWindow();
    }
  });

  seek.addEventListener('input', () => {
    dragging = true;
    showTip(Number(seek.value));
  });
  seek.addEventListener('change', () => {
    dragging = false;
    tip.hidden = true;
    jump(Number(seek.value));
  });
  seek.addEventListener('pointermove', (event) => {
    const { left, width } = seek.getBoundingClientRect();
    if (event.pointerType === 'mouse' && width)
      showTip(
        Math.min(1, Math.max(0, (event.clientX - left) / width)) * length
      );
  });
  seek.addEventListener('pointerleave', () => {
    if (!dragging) tip.hidden = true;
  });
  function showTip(at: number) {
    if (!length) return;
    const chapter = chapterAt(film.chapters, at);
    tip.textContent = `${clockOf(at, length)}${chapter ? `  ${chapter.title}` : ''}`;
    tip.style.setProperty('--at', `${at / length}`);
    tip.hidden = false;
  }
  volume.addEventListener('input', () => setVolume(Number(volume.value)));

  // On the picture: a click plays and pauses. A finger's tap shows the
  // controls, and two taps on a side go back or forward.
  let tapped = 0;
  media.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') {
      if (event.button === 0) toggle();
      return;
    }
    const { left, width } = media.getBoundingClientRect();
    const side = (event.clientX - left) / width;
    if (Date.now() - tapped < 300 && (side < 0.35 || side > 0.65)) {
      jumpBy(side < 0.35 ? -10 : 10);
      tapped = Date.now();
    } else {
      tapped = Date.now();
      if (main.classList.contains('quiet') || media.paused) awake();
      else main.classList.add('quiet');
    }
  });
  media.addEventListener('dblclick', () => {
    if (matchMedia('(pointer: fine)').matches) fullScreen();
  });

  /* --------------------------------------------------- what the film says */

  const tracks = film.tracks.map((one) =>
    make('track', {
      kind: 'captions',
      src: one.src,
      srclang: one.language,
      label: one.name,
    })
  );
  media.append(...tracks);
  for (const { track } of tracks) {
    track.mode = 'disabled';
    track.addEventListener('cuechange', drawCaption);
  }
  // Captions of the stream itself would show beside ours.
  media.textTracks.addEventListener('addtrack', ({ track }) => {
    if (track && !tracks.some((one) => one.track === track))
      track.mode = 'disabled';
  });
  // An iPhone's own full screen draws captions itself.
  const ownScreen = (mode: TextTrackMode) => () => {
    if (tracks[shown]) tracks[shown].track.mode = mode;
  };
  media.addEventListener('webkitbeginfullscreen', ownScreen('showing'));
  media.addEventListener('webkitendfullscreen', ownScreen('hidden'));

  const hear = (names: string, then: () => void) =>
    names.split(' ').forEach((name) => media.addEventListener(name, then));
  hear('durationchange', () => {
    if (Number.isFinite(media.duration) && media.duration > 0)
      length = media.duration;
    drawLength();
  });
  hear('timeupdate', () => {
    if (!media.paused && !media.seeking) {
      teller.seen.at(media.currentTime);
      teller.at(media.currentTime);
      if (holdAt !== null) holdAt = Math.max(holdAt, media.currentTime);
    }
    draw();
  });
  hear('seeking', () => teller.seen.cut());
  hear('waiting stalled', () => loading(wanted && media.readyState < 3));
  hear('playing canplay seeked', () => {
    loading(false);
    if (media.paused) return;
    tries = 0;
    hideNote();
  });
  hear('play', () => {
    // Pressed on a headset, or on a locked phone.
    if (!wanted) start();
    draw();
    awake();
  });
  hear('pause', () => {
    teller.seen.cut();
    draw();
    awake();
    if (media.ended || !begun) return;
    // A browser pauses by itself when a headset is pulled out.
    if (!media.error && media.readyState > 2) wanted = false;
    void tell();
  });
  hear('ended', () => {
    wanted = false;
    holdAt = null;
    teller.at(length);
    void teller.tell({ leaving: true });
    draw();
    cover({
      title: '',
      press: {
        words: film.sound ? WORDS.listenAgain : WORDS.watchAgain,
        go: start,
      },
      link: film.next
        ? { words: WORDS.next, to: film.next.href, title: film.next.title }
        : null,
    });
  });
  hear('error', () => {
    // hls.js says itself what went wrong.
    if (!media.hasAttribute('src') || hls || over) return;
    if (media.error?.code === 3 || tries > 4) cannot();
    else lost();
  });
  hear('volumechange', () => {
    const quiet = media.muted || media.volume === 0;
    sound.set(quiet ? 'quiet' : 'sound', quiet ? WORDS.unmute : WORDS.mute);
    volume.value = `${quiet ? 0 : media.volume}`;
    volume.style.setProperty('--done', volume.value);
    memory.set('volume', `${media.volume}`);
  });

  const tell = () => {
    tellParent({
      from: 'levuche-player',
      is: 'position',
      seconds: Math.floor(now()),
    });
    return teller.tell();
  };
  setInterval(() => {
    if (wanted && !media.paused) void tell();
  }, TELL_EVERY);
  addEventListener('pagehide', () => {
    if (begun) void teller.tell({ leaving: true });
  });
  addEventListener('online', () => {
    if (tries) void renew(place);
  });
  document.addEventListener('fullscreenchange', () => {
    const on = document.fullscreenElement !== null;
    full.set(
      on ? 'leave' : 'full',
      on ? WORDS.leaveFullScreen : WORDS.fullScreen
    );
  });

  /* ------------------------------------------------------------ drawing */

  function colours() {
    const dark =
      !film.sound ||
      document.documentElement.dataset.theme === 'dark' ||
      (document.documentElement.dataset.theme === 'auto' &&
        matchMedia('(prefers-color-scheme: dark)').matches);
    const { colour, words: on } = colourOn(
      film.accent,
      dark ? '#171717' : '#ffffff'
    );
    main.style.setProperty('--accent', colour);
    main.style.setProperty('--on-accent', on);
  }
  function drawLength() {
    seek.max = `${length}`;
    seek.disabled = !length;
    marks.replaceChildren(
      ...film.chapters
        .filter((one) => one.at > 0 && one.at < length)
        .map((one) => {
          const mark = make('i');
          mark.style.setProperty('--at', `${one.at / length}`);
          return mark;
        })
    );
    draw();
  }
  function draw() {
    const at = media.ended ? length : now();
    const going = wanted && !media.ended;
    playing.set(going ? 'pause' : 'play', going ? WORDS.pause : WORDS.play);
    big.element.hidden = going || !front.hidden || film.sound;
    main.classList.toggle('begun', begun);
    if (!dragging) seek.value = `${at}`;
    seek.style.setProperty('--done', `${length ? at / length : 0}`);
    seek.setAttribute(
      'aria-valuetext',
      WORDS.placeOf
        .replace('{at}', spoken(at))
        .replace('{length}', spoken(length))
    );
    time.textContent = `${clockOf(at, length)} / ${clockOf(length)}`;
  }
  function loading(on: boolean) {
    wheel.hidden = !on;
    main.setAttribute('aria-busy', `${on}`);
  }

  /** Something in place of the film, with at most one press and one link. */
  function cover({
    title,
    note: more,
    press,
    link,
  }: {
    title: string;
    note?: string;
    press?: { words: string; go: () => void };
    link?: { words: string; to: string; title?: string } | null;
  }) {
    const inside: Node[] = [];
    if (title) inside.push(make('p', { role: 'alert' }, title));
    if (more) inside.push(make('p', { class: 'more' }, more));
    if (link) {
      // A press of theirs takes them there; the player never does by itself.
      const to = make(
        'a',
        { class: 'press', href: link.to, target: '_top' },
        link.title ? `${link.words}: ${link.title}` : link.words
      );
      inside.push(to);
    }
    if (press) {
      const again = make(
        'button',
        { type: 'button', class: link ? 'press plain' : 'press' },
        press.words
      );
      again.addEventListener('click', press.go);
      inside.push(again);
    }
    front.replaceChildren(...inside);
    front.hidden = false;
    main.classList.remove('quiet');
    hideNote();
    draw();
  }
  function uncover() {
    const had = front.contains(document.activeElement);
    front.hidden = true;
    front.replaceChildren();
    if (had) playing.element.focus();
    draw();
  }

  let noteEnds = 0;
  function say(text: string, stays = false) {
    clearTimeout(noteEnds);
    note.textContent = text;
    if (!stays) noteEnds = window.setTimeout(hideNote, 6000);
  }
  function hideNote() {
    clearTimeout(noteEnds);
    note.textContent = '';
  }

  /** The controls show, and go again while it plays and nobody uses them. */
  function awake() {
    main.classList.remove('quiet');
    clearTimeout(fading);
    if (film.sound) return;
    fading = window.setTimeout(() => {
      const used =
        !menu.hidden || !front.hidden || bar.querySelector(':focus-visible');
      if (!media.paused && !used) main.classList.add('quiet');
    }, 3000);
  }
  main.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') awake();
  });
  main.addEventListener('focusin', awake);
  document.addEventListener('pointerdown', (event) => {
    const on = event.target as Node;
    if (!menu.hidden && !menu.contains(on) && !settings.element.contains(on))
      panel(false);
  });

  /* ----------------------------------------------------- the beginning */

  const kept = teller.kept();
  if (kept) place = kept.position;
  void teller.leftover();
  const loud = Number(memory.get('volume') ?? 1);
  if (loud >= 0 && loud < 1) media.volume = loud;
  // An iPhone keeps its volume to its own buttons.
  media.volume = Math.min(media.volume, 0.99);
  volume.hidden = media.volume === 1;
  if (loud === 1 && !volume.hidden) media.volume = 1;
  volume.value = `${media.volume}`;
  volume.style.setProperty('--done', volume.value);
  small.element.hidden =
    film.sound ||
    !(document.pictureInPictureEnabled || video.webkitSetPresentationMode);
  full.element.hidden =
    film.sound || !(document.fullscreenEnabled || video.webkitEnterFullscreen);
  speeds.select.value = `${speed}`;
  if (first.shown >= 0) captions(first.shown);
  renewLater();
  drawLength();
  if (browser === 'none') cannot();
  lockScreen();

  /** The title and keys on a locked phone and on a headset. */
  function lockScreen() {
    const session = navigator.mediaSession;
    if (!session) return;
    session.metadata = new MediaMetadata({
      title: film.title,
      artwork: links.poster ? [{ src: links.poster }] : [],
    });
    const acts: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', start],
      ['pause', stop],
      ['seekbackward', () => jumpBy(-10)],
      ['seekforward', () => jumpBy(10)],
      ['seekto', ({ seekTime }) => jump(seekTime ?? now())],
    ];
    for (const [name, act] of acts)
      try {
        session.setActionHandler(name, act);
      } catch {
        // A browser without that key.
      }
  }
}

/** hls.js, only in a browser that needs it. Null when it didn't come. */
function loadHls(address: string): Promise<HlsMaker | null> {
  return new Promise((done) => {
    const script = document.createElement('script');
    script.src = address;
    script.onload = () =>
      done((window as unknown as { Hls?: HlsMaker }).Hls ?? null);
    script.onerror = () => done(null);
    document.head.append(script);
  });
}

// Last, when all of the above is there.
const root = document.querySelector<HTMLElement>('main[data-film]');
if (root) play(root, JSON.parse(root.dataset.film!) as FilmData);
