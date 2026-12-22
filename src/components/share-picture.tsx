import {
  colorHex,
  fixContrast,
  initials,
  SCHEME_COLORS,
  type SiteColors,
  type SiteTheme,
} from '@levuche/ui';
import { SHARE_PICTURE, type ShareCard } from '@/lib/sharing';

/** The theme's colours as plain hex, repaired where they'd be hard to read. */
export function cardColors(theme: Record<string, unknown>) {
  const own = fixContrast(theme as SiteTheme);
  const scheme = own.scheme === 'dark' ? 'dark' : 'light';
  const pick = (key: keyof SiteColors) => {
    const value = own.colors?.[key];
    return (
      (typeof value === 'string' && colorHex(value)) ||
      SCHEME_COLORS[scheme][key]
    );
  };
  return {
    bg: pick('bg'),
    surface: pick('surface'),
    text: pick('text'),
    text2: pick('text2'),
    accent: pick('accent'),
    onAccent: pick('onAccent'),
  };
}

const cut = (words: string, max: number) =>
  words.length > max ? `${words.slice(0, max - 1).trimEnd()}…` : words;

/**
 * A page's sharing picture (#7), 1200 × 630: the creator's photo (or their
 * initials) and name, their tagline and the page's address, in their
 * theme's colours. The levuche.page Worker draws it into a PNG with
 * @vercel/og, which understands only inline styles and flex boxes, so
 * every box here with more than one child is a flex box. The app draws the
 * same element, scaled down, as a preview.
 *
 * The two colour strips are positioned boxes. A browser paints positioned
 * boxes over plain ones, whatever their order, so the photo and the words
 * are positioned too (`position: relative`): then the browser paints them
 * in order, over the strips, as @vercel/og does. Without it the app's
 * preview hid most of the photo under the side strip.
 *
 * `photo` is the picture to show: a data: address in the Worker, which
 * fetches it first, or the card's own address in the app.
 *
 * A card with the creator's own picture (C17) shows just that picture, cut
 * to fill, as apps will: the app's preview. The Worker sends that picture
 * as a photo and draws only cards without one.
 */
export function SharePicture({
  card,
  photo = card.photo,
}: {
  card: ShareCard;
  photo?: string | null;
}) {
  if (card.picture)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a fixed-size preview of an address the creator set, drawn scaled down
      <img
        src={card.picture}
        alt=""
        data-own-share-picture
        style={{
          width: SHARE_PICTURE.width,
          height: SHARE_PICTURE.height,
          objectFit: 'cover',
          display: 'block',
        }}
      />
    );
  const colors = cardColors(card.theme);
  const name = cut(card.name, 60);
  const nameSize = name.length <= 14 ? 92 : name.length <= 26 ? 72 : 56;
  return (
    <div
      style={{
        width: SHARE_PICTURE.width,
        height: SHARE_PICTURE.height,
        display: 'flex',
        alignItems: 'center',
        gap: 64,
        padding: '0 88px',
        background: colors.bg,
        color: colors.text,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          bottom: 0,
          width: 300,
          background: colors.surface,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 18,
          background: colors.accent,
        }}
      />
      {photo ? (
        // A plain <img>: the Worker draws it into the picture.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          data-share-photo
          width={320}
          height={320}
          style={{
            width: 320,
            height: 320,
            flexShrink: 0,
            position: 'relative',
            borderRadius: 9999,
            objectFit: 'cover',
            border: `10px solid ${colors.accent}`,
          }}
        />
      ) : (
        <div
          data-share-photo
          style={{
            width: 320,
            height: 320,
            flexShrink: 0,
            position: 'relative',
            borderRadius: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: colors.accent,
            color: colors.onAccent,
            fontSize: 128,
            fontWeight: 700,
          }}
        >
          {initials(card.name) || '·'}
        </div>
      )}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          flex: 1,
          minWidth: 0,
          position: 'relative',
        }}
      >
        <div
          style={{
            fontSize: nameSize,
            fontWeight: 700,
            lineHeight: 1.1,
            letterSpacing: '-0.01em',
          }}
        >
          {name}
        </div>
        {card.tagline ? (
          <div style={{ fontSize: 36, lineHeight: 1.35, color: colors.text2 }}>
            {cut(card.tagline, 110)}
          </div>
        ) : null}
        <div style={{ display: 'flex', marginTop: 12 }}>
          <div
            style={{
              fontSize: 30,
              padding: '12px 28px',
              borderRadius: 9999,
              background: colors.accent,
              color: colors.onAccent,
            }}
          >
            {cut(card.address, 48)}
          </div>
        </div>
      </div>
    </div>
  );
}
