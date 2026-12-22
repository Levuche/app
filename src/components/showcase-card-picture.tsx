import { initials } from '@levuche/ui';
import { SHARE_PICTURE } from '@/lib/sharing';
import type { ShowcaseCard } from '@/lib/showcase-card';
import { cardColors } from './share-picture';

const cut = (words: string, max: number) =>
  words.length > max ? `${words.slice(0, max - 1).trimEnd()}…` : words;

/** The page's screen inside the phone, in CSS pixels. */
const SCREEN = { width: 300, height: 640 } as const;

/**
 * A showcase link's picture in a chat (owner, 22 Dec 2026), 1200 × 630:
 * on the right, a phone showing the creator's own page (their photo, name,
 * tagline and the first pictures on it, else its first buttons), and on
 * the left "Made for @handle" and the name, in the page's colours. A plain
 * template read as an ad; this shows the page itself.
 *
 * Drawn by @vercel/og (next/og), which understands only inline styles and
 * flex boxes: every box with more than one child is a flex box. `photo`
 * and `pictures` are data: addresses (JPEG or PNG) or null, in the card's
 * order; a missing picture is left out, and a missing photo shows the
 * name's initials.
 */
export function ShowcaseCardPicture({
  card,
  photo,
  pictures,
}: {
  card: ShowcaseCard;
  photo: string | null;
  pictures: (string | null)[];
}) {
  const colors = cardColors(card.theme);
  const name = cut(card.name, 40);
  const nameSize = name.length <= 14 ? 76 : name.length <= 24 ? 60 : 46;
  const tiles = card.pictures
    .map((one, at) => ({ ...one, data: pictures[at] ?? null }))
    .filter((one) => one.data);
  const shown =
    tiles.length >= 2 ? tiles.slice(0, tiles.length >= 4 ? 4 : 2) : [];
  const avatar = (size: number, ring: number, font: number) =>
    photo ? (
      // eslint-disable-next-line @next/next/no-img-element -- drawn into a picture by @vercel/og
      <img
        src={photo}
        alt=""
        width={size}
        height={size}
        style={{
          width: size,
          height: size,
          borderRadius: 9999,
          objectFit: 'cover',
          border: `${ring}px solid ${colors.accent}`,
          flexShrink: 0,
        }}
      />
    ) : (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: colors.accent,
          color: colors.onAccent,
          fontSize: font,
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {initials(card.name) || '·'}
      </div>
    );

  return (
    <div
      style={{
        width: SHARE_PICTURE.width,
        height: SHARE_PICTURE.height,
        display: 'flex',
        alignItems: 'center',
        background: colors.bg,
        color: colors.text,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* A wide circle of the page's own colour behind the phone. */}
      <div
        style={{
          position: 'absolute',
          right: -170,
          top: -150,
          width: 860,
          height: 860,
          borderRadius: 9999,
          background: colors.accent,
          opacity: 0.12,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 14,
          background: colors.accent,
        }}
      />

      {/* Who it's for. */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 26,
          width: 640,
          paddingLeft: 76,
          position: 'relative',
        }}
      >
        <div style={{ display: 'flex' }}>
          <div
            style={{
              display: 'flex',
              fontSize: 28,
              padding: '10px 26px',
              borderRadius: 9999,
              background: colors.accent,
              color: colors.onAccent,
            }}
          >
            {cut(`Made for ${card.handle}`, 40)}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: nameSize,
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: '-0.02em',
          }}
        >
          {name}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: 34,
            lineHeight: 1.3,
            color: colors.text2,
          }}
        >
          We made you a page. Take a look.
        </div>
      </div>

      {/* Their page, on a phone. */}
      <div
        style={{
          position: 'absolute',
          left: 772,
          top: 52,
          display: 'flex',
          padding: 12,
          borderRadius: 52,
          background: '#0b0b0f',
          transform: 'rotate(4deg)',
          boxShadow: '0 30px 60px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            width: SCREEN.width,
            height: SCREEN.height,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
            padding: '40px 18px 0',
            borderRadius: 42,
            background: colors.bg,
            overflow: 'hidden',
          }}
        >
          {avatar(92, 4, 34)}
          <div
            style={{
              display: 'flex',
              fontSize: card.name.length <= 16 ? 24 : 19,
              fontWeight: 700,
              textAlign: 'center',
            }}
          >
            {cut(card.name, 26)}
          </div>
          {card.tagline ? (
            <div
              style={{
                display: 'flex',
                fontSize: 14,
                lineHeight: 1.4,
                textAlign: 'center',
                color: colors.text2,
              }}
            >
              {cut(card.tagline, 90)}
            </div>
          ) : null}
          {shown.length ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                width: SCREEN.width - 36,
                marginTop: 6,
              }}
            >
              {shown.map((tile) => (
                <div
                  key={tile.src}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    width: (SCREEN.width - 36 - 10) / 2,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a picture by @vercel/og */}
                  <img
                    src={tile.data!}
                    alt=""
                    width={(SCREEN.width - 36 - 10) / 2}
                    height={170}
                    style={{
                      width: (SCREEN.width - 36 - 10) / 2,
                      height: 170,
                      borderRadius: 14,
                      objectFit: 'cover',
                    }}
                  />
                  {tile.title ? (
                    <div
                      style={{ display: 'flex', fontSize: 12, lineHeight: 1.3 }}
                    >
                      {cut(tile.title, 34)}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            card.buttons.map((label) => (
              <div
                key={label}
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  width: SCREEN.width - 36,
                  padding: '14px 12px',
                  borderRadius: 14,
                  fontSize: 15,
                  background: colors.accent,
                  color: colors.onAccent,
                }}
              >
                {label}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
