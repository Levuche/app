/*
 * Every word people read in the lesson player (docs/COURSES.md, "The
 * player"). Plain data, since the player's own script carries it too. `film`
 * words say "video" or "sound"; the rest fit both.
 */

/** Said in place of a film, by the Worker. `{what}` is "video" or "sound". */
export const PLAYER_PAGES = {
  'no-script':
    'This {what} needs JavaScript. Turn it on for this page in your browser, then open the lesson again.',
  'not-here': 'This {what} isn’t available right now.',
  shut: 'You can’t open this {what} right now.',
  again: 'This page has been open for a while. Open the lesson again to go on.',
  'not-framed': 'This {what} plays inside its lesson.',
  later: 'This {what} couldn’t load. Try again in a moment.',
  slow: 'That was a lot of tries. Wait a minute, then try again.',
  lesson: 'Open the lesson',
  retry: 'Try again',
} as const;
export type PlayerPage = Exclude<
  keyof typeof PLAYER_PAGES,
  'lesson' | 'retry' | 'no-script'
>;

export const pageWords = (
  name: keyof typeof PLAYER_PAGES,
  sound: boolean
): string => PLAYER_PAGES[name].replace('{what}', sound ? 'sound' : 'video');

export const PLAYER_WORDS = {
  player: 'Player',
  play: 'Play',
  pause: 'Pause',
  back: 'Back 10 seconds',
  forward: 'Forward 10 seconds',
  place: 'Where you are',
  placeOf: '{at} of {length}',
  mute: 'Turn sound off',
  unmute: 'Turn sound on',
  volume: 'Volume',
  settings: 'Settings',
  speed: 'Speed',
  normalSpeed: 'Normal',
  quality: 'Quality',
  automaticQuality: 'Automatic',
  captions: 'Captions',
  noCaptions: 'Off',
  automatic: 'automatic',
  automaticNote: 'Automatic captions. They may have mistakes.',
  chapters: 'Chapters',
  pickChapter: 'Go to a chapter',
  fullScreen: 'Full screen',
  leaveFullScreen: 'Leave full screen',
  smallWindow: 'Play in a small window',
  loading: 'Loading',
  offline: 'The connection is gone. It goes on by itself when it’s back.',
  elsewhere: 'This lesson is playing somewhere else',
  elsewhereNote: 'You can watch in two places at once.',
  watchHere: 'Watch here',
  cantPlay:
    'This browser can’t play it. Try a newer version, or another browser.',
  next: 'Next lesson',
  watchAgain: 'Watch again',
  listenAgain: 'Listen again',
  over: 'This lesson can’t go on here. Open it again to see why.',
  openLesson: 'Open the lesson',
  noSkipping: 'You can skip ahead once you’ve seen all of it.',
  keys: 'Keys: Space or K plays and pauses. J and L go back and forward 10 seconds, the left and right arrows 5. Up and down change the volume. M turns the sound off, C the captions, F is full screen. 0 to 9 go to a part.',
} as const;
