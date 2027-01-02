/*
 * The email to a page's owner and admins when its courses' video comes near
 * a limit, or reaches it.
 */
import { CONTACT_URL } from '../fonts.ts';
import type { Use } from './media-view.ts';

const count = (n: number) => Math.round(n).toLocaleString('en-US');

export function videoUseEmail(
  what: 'stored' | 'watched',
  percent: number,
  use: Use,
  { link }: { link: string }
): { subject: string; text: string } {
  const full = percent >= 100;
  const stored = what === 'stored';
  const amount = `${count(use.minutes)} of ${count(use.limit)} minutes`;
  const text = stored
    ? [
        `Your courses keep ${amount} of video.`,
        full
          ? 'You can’t upload more video for now. Everything you have keeps working, and your learners notice nothing.'
          : 'When it’s full, you can’t upload more video. Your learners will notice nothing.',
        'To make room, remove videos you don’t use.',
      ]
    : [
        `Your learners have watched ${amount} of video in 12 months.`,
        full
          ? 'They can go on watching. New video and new sales of your courses wait until this goes down or you have more.'
          : 'At the limit, learners can go on watching, but new video and new sales of your courses wait.',
      ];
  return {
    subject: full
      ? stored
        ? 'Your courses’ video is full'
        : 'Your learners have watched a year’s video'
      : stored
        ? 'Your courses’ video is nearly full'
        : 'Your learners have watched most of a year’s video',
    text: [
      ...text,
      `Need more? Tell us about your courses: ${CONTACT_URL}`,
      `Your page: ${link}`,
    ].join('\n\n'),
  };
}
