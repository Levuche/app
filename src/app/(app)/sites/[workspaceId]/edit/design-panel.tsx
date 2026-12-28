'use client';

import {
  BACKGROUND_LAYERS_SETTING,
  colorHex,
  SITE_LOOK_NAMES,
  SITE_LOOKS,
  type BackgroundLayer,
  PAGE_CUSTOM_STYLE_SETTING,
  PAGE_SECTION_DEFAULT_SETTINGS,
  lookTypeScale,
} from '@levuche/ui';
import { useState, type ReactNode } from 'react';
import {
  PictureUpload,
  PictureUploads,
  SettingsFields,
  type UploadPicture,
} from '@/components/settings-fields';
import {
  BACKGROUND_PICTURES,
  backgroundPictureAddress,
  backgroundPictureId,
  backgroundPictureSmall,
} from '@/lib/background-pictures';
import { SettingNote } from '@/components/settings/setting-note';
import { buttonClasses } from '@/lib/button';
import { exampleThemeOn } from '@/lib/example-start';
import {
  pageFontWarnings,
  pageStyleWarnings,
  typeScaleWarnings,
} from '@/lib/style-checks';
import { TYPE_SCALE_SETTINGS } from '@/lib/type-scale';
import {
  ACCENT_PRESETS,
  accentMoved,
  BACKGROUND_PRESETS,
  DESIGN_ENTRANCES,
  DESIGN_HOVERS,
  DESIGN_MOTION_CHOICES,
  DESIGN_SCHEMES,
  designColors,
  designEntrance,
  designHeadingColor,
  designHighlightColor,
  designHover,
  designMotionChoice,
  designRows,
  DESIGN_MENUS,
  DESIGN_ROWS,
  designMenu,
  designLayers,
  designPageBackground,
  designPicture,
  designScheme,
  designSectionDefaults,
  designSizing,
  type DesignVersion,
  GLOW_CORNERS,
  glowCorner,
  GRADIENT_ANGLES,
  gradientAngle,
  BACKGROUND_DRIFTS,
  backgroundDrift,
  backgroundDriftSpeed,
  DRIFT_SPEED_CHOICES,
  gradientMoves,
  hasOwnColors,
  hexCode,
  headingColorProblem,
  highlightColorProblem,
  highlightShades,
  PAGE_BACKGROUNDS,
  type HeadingColorKind,
  type PageDesign,
  pageForPicked,
  pickedAccent,
  PICTURE_BLURS,
  PICTURE_COVERS,
  PICTURE_FADES,
  PICTURE_POSITIONS,
  pictureBlur,
  pictureCover,
  pictureFade,
  readableOn,
  starsTwinkle,
  withAccent,
  withBackground,
  withCustomCss,
  withPageSectionDefaults,
  withTypeScale,
  withEntrance,
  withGlowCorner,
  withGradientAngle,
  withGradientMove,
  withHeadingColor,
  withHighlightColor,
  withHover,
  withMotionChoice,
  withMenu,
  withRows,
  withLook,
  withLookColors,
  withoutSizing,
  withPageBackground,
  withPageLayers,
  withPagePicture,
  withPictureBlur,
  withPictureCover,
  withPictureFade,
  withPicturePosition,
  withScheme,
  withBackgroundDrift,
  withStarsTwinkle,
} from '@/lib/design';
import type { PageFrame } from '@/lib/page-layout';
import { designFoldOpen, type DesignFold } from '@/lib/design-folds';
import { DesignGroup, keepDesignFold, useDesignFolds } from './design-fold';
import { FontFields, type UploadFont } from './font-fields';
import { SizeFields } from './size-fields';
import { Tip } from '@/components/app-ui/tooltip';

/** A tile for one choice: a hidden radio, drawn as the whole tile. */
const tile =
  'border-lv-line bg-lv-surface rounded-app-md peer-checked:border-lv-brand peer-focus-visible:outline-lv-primary flex h-full cursor-pointer flex-col gap-2 border p-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:cursor-default';

const legend = 'text-app-body mb-1 p-0 font-semibold';
const hint = 'text-lv-text-2 text-app-small m-0';

const FRAMES: { value: PageFrame; label: string; hint: string }[] = [
  {
    value: 'beside',
    label: 'Profile beside the rest',
    hint: 'Your profile stays on the left as people scroll. With only one or two links, the page is one column.',
  },
  {
    value: 'column',
    label: 'One column',
    hint: 'Everything in one centred column, as on a phone.',
  },
];

const VERSIONS: { value: DesignVersion; label: string }[] = [
  { value: 'light', label: 'Light version' },
  { value: 'dark', label: 'Dark version' },
];

/**
 * The editor's Design tab (#3): how the whole page looks, top to bottom in
 * the order people decide. A ready-made look first, then light, dark or the
 * visitor's device, two colours, fonts and text size (C11, with fonts the
 * creator uploads through `uploadFont`), sizes and spacing (C18), how the
 * page moves and the layout on bigger screens.
 * Each change shows in the preview at once and saves as the draft; the
 * editor does the saving.
 *
 * A page that follows the device has a light and a dark version of its
 * colours. `version` is the one the colour fields change and the preview
 * shows; the editor keeps it. `upload` sends a background picture (#24);
 * without it, a picture can't be added.
 */
export function DesignPanel({
  design,
  frame,
  readOnly,
  version,
  upload,
  uploadFont,
  onDesign,
  onFrame,
  onVersion,
  arranging = false,
  onArrange,
  severalPages = false,
}: {
  design: PageDesign;
  frame: PageFrame;
  readOnly: boolean;
  version: DesignVersion;
  upload?: UploadPicture;
  uploadFont?: UploadFont;
  onDesign: (design: PageDesign) => void;
  onFrame: (frame: PageFrame) => void;
  onVersion: (version: DesignVersion) => void;
  /** Whether the preview shows the Arrange board, and the press that opens or closes it. */
  arranging?: boolean;
  onArrange?: () => void;
  /** Whether the site has pages beside Home, so a menu joins them (#6). */
  severalPages?: boolean;
}) {
  const scheme = designScheme(design);
  const both = scheme === 'auto';
  const colors = designColors(design, both ? version : 'light');
  const shownVersion = both ? version : 'light';
  // The colour picked for buttons and links, and how the page moved it so
  // they stand out (#247).
  const picked = pickedAccent(design, shownVersion);
  const moved = accentMoved(design, shownVersion);
  const keepOn = pageForPicked(design, shownVersion);
  const pageFallback = version === 'dark' && both ? '#0f1020' : '#ffffff';
  // A dark page gets the brighter set of ready accents.
  const darkPage =
    readableOn((colors.bg && colorHex(colors.bg)) || pageFallback) ===
    '#ffffff';
  const sizing = designSizing(design);
  // Every section's look (#770), and the section style checks' warnings
  // on it, each under its group as on a section's Style tab.
  const everySection = designSectionDefaults(design);
  const everySectionWarnings = pageStyleWarnings(design);
  // The page's own text styles (app#1142), their warnings, and the look's
  // starting set, offered while the page has none.
  const typeScale = design.typeScale ?? {};
  const typeScaleNotes = typeScaleWarnings(design);
  const lookScale = design.look ? lookTypeScale(design.look) : undefined;
  const entrance = designEntrance(design);
  const hover = designHover(design);
  const rows = designRows(design);
  const corner = glowCorner(design);
  const angle = gradientAngle(design);
  const moves = gradientMoves(design);
  const twinkles = starsTwinkle(design);
  const drift = backgroundDrift(design);
  const driftSpeed = backgroundDriftSpeed(design);
  const picture = designPicture(design);
  // The last picture, so picking another background and back keeps it,
  // with its cover and position.
  const [lastPicture, setLastPicture] = useState<typeof picture>();
  // The last glow's corner, so picking another background and back to the
  // glow keeps it rather than going back to Top.
  const [lastCorner, setLastCorner] = useState<typeof corner>();
  // Picked "A picture" with none yet: the pictures to pick from wait.
  const [picking, setPicking] = useState(false);
  // Picked "Your own layers": the list stays open, even while it matches a
  // ready-made one.
  const [ownLayers, setOwnLayers] = useState(false);
  // How many times the sizes went back to the usual ones (SizeFields).
  const [sizesReset, setSizesReset] = useState(0);
  const shown = designPageBackground(design);
  const background = picking
    ? 'picture'
    : ownLayers && shown === 'dots-glow'
      ? 'layers'
      : shown;
  const ready = backgroundPictureId(picture?.src);
  const layers = designLayers(design);
  const worn = exampleThemeOn(design);
  // The groups this device keeps open (#706). A folded group's row says
  // its name, so its own heading is kept for screen readers only.
  const kept = useDesignFolds();
  const group = (name: DesignFold, speaks = false) => ({
    name,
    open: designFoldOpen(kept, name, speaks),
    onOpen: (open: boolean) => keepDesignFold(kept, name, open),
  });
  const top = 'sr-only';

  return (
    <div className="border-lv-line flex flex-col border-t" data-design-panel>
      <DesignGroup {...group('look')}>
        <fieldset disabled={readOnly} className="m-0 border-0 p-0">
          <legend className={top}>Look</legend>
          <p className={`${hint} mb-3`}>
            Start from a look. You can change its colours and font below.
          </p>
          {design.look || !design.colors ? null : (
            // No look is picked (#701): say what the page has in its place.
            <p className={`${hint} mb-3`} data-design-no-look>
              {worn
                ? `None of these is picked: your page has the ${worn.name} theme from an example. Pick a look to use it instead.`
                : 'None of these is picked: your page has colours of its own. Pick a look to use it instead.'}
            </p>
          )}
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            data-design-looks
          >
            {SITE_LOOK_NAMES.map((name) => {
              const look = SITE_LOOKS[name];
              const swatch = look.theme.colors ?? {};
              return (
                <label key={name} className="relative" data-look={name}>
                  <input
                    type="radio"
                    name="design-look"
                    value={name}
                    checked={design.look === name}
                    onChange={() => onDesign(withLook(design, name))}
                    className="peer sr-only"
                  />
                  <span className={tile}>
                    <span
                      aria-hidden
                      className="flex h-16 flex-col justify-end gap-1.5 rounded-[10px] border p-2"
                      style={{
                        background: swatch.bg,
                        borderColor: swatch.border,
                        color: swatch.text,
                        fontFamily: look.theme.font,
                      }}
                    >
                      <span className="text-app-small leading-none font-semibold">
                        Aa
                      </span>
                      <span
                        className="block h-2.5 w-12 rounded-full"
                        style={{ background: swatch.accent }}
                      />
                    </span>
                    <span className="font-semibold">{look.title}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset
          disabled={readOnly}
          className="m-0 border-0 p-0"
          data-design-schemes
        >
          <legend className={`${legend} mb-3`}>Light or dark</legend>
          <div className="flex flex-col gap-2">
            {DESIGN_SCHEMES.map((one) => (
              <Choice
                key={one.id}
                name="design-scheme"
                value={one.id}
                checked={scheme === one.id}
                onChange={() => {
                  onDesign(withScheme(design, one.id));
                  if (one.id !== 'auto') onVersion(one.id);
                }}
              >
                <span className="font-semibold">{one.label}</span>
                <span className={hint}>{one.hint}</span>
              </Choice>
            ))}
          </div>
        </fieldset>
      </DesignGroup>

      <DesignGroup {...group('colours')}>
        <fieldset disabled={readOnly} className="m-0 border-0 p-0">
          <legend className={top}>Colours</legend>
          <p className={`${hint} mb-3`}>
            Words change colour on their own if they’d be hard to read.
          </p>
          {both ? (
            <fieldset className="mb-4 border-0 p-0" data-design-versions>
              <legend className={legend}>Colours for</legend>
              <p className={`${hint} mb-2`}>
                The preview shows the version you’re changing.
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {VERSIONS.map((one) => (
                  <Choice
                    key={one.value}
                    name="design-version"
                    value={one.value}
                    checked={version === one.value}
                    onChange={() => onVersion(one.value)}
                  >
                    <span className="font-semibold">{one.label}</span>
                  </Choice>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="flex flex-col gap-3">
            <ColorField
              id="design-accent"
              label="Buttons and links"
              value={picked ?? colors.accent}
              fallback={darkPage ? '#60a5fa' : '#2563eb'}
              presets={ACCENT_PRESETS[darkPage ? 'dark' : 'light']}
              presetsLabel="Ready accent colours"
              onChange={(hex) =>
                onDesign(withAccent(design, hex, both ? version : 'light'))
              }
              note={
                moved
                  ? moved.buttons
                    ? `Shown a shade ${moved.way} on your page so buttons and links stand out: buttons ${moved.buttons}${moved.links ? `, links ${moved.links}` : ''}.`
                    : `Links are shown a shade ${moved.way} on your page so they’re easy to read: ${moved.links}.`
                  : undefined
              }
              noteAction={
                moved && keepOn && !readOnly ? (
                  <button
                    type="button"
                    className={buttonClasses('quiet', 'self-start px-3')}
                    onClick={() =>
                      onDesign(
                        withBackground(
                          design,
                          keepOn.hex,
                          both ? version : 'light'
                        )
                      )
                    }
                  >
                    Keep it as picked on a {keepOn.name} page
                  </button>
                ) : null
              }
            />
            <ColorField
              id="design-bg"
              label="Page background"
              value={colors.bg}
              fallback={pageFallback}
              presets={BACKGROUND_PRESETS}
              presetsLabel="Ready page colours"
              onChange={(hex) =>
                onDesign(withBackground(design, hex, both ? version : 'light'))
              }
            />
            <HighlightColorField
              design={design}
              fallback={colors.text ?? (darkPage ? '#f5f5f5' : '#171717')}
              readOnly={readOnly}
              onDesign={onDesign}
            />
            <HeadingColorField
              key={`heading-${shownVersion}`}
              kind="heading"
              design={design}
              version={shownVersion}
              fallback={colors.text ?? (darkPage ? '#f5f5f5' : '#171717')}
              readOnly={readOnly}
              onDesign={onDesign}
            />
            <HeadingColorField
              key={`subheading-${shownVersion}`}
              kind="subheading"
              design={design}
              version={shownVersion}
              fallback={colors.text ?? (darkPage ? '#f5f5f5' : '#171717')}
              readOnly={readOnly}
              onDesign={onDesign}
            />
            {design.look && hasOwnColors(design) && !readOnly ? (
              <button
                type="button"
                className={buttonClasses('quiet', 'self-start')}
                onClick={() => onDesign(withLookColors(design))}
              >
                Use {SITE_LOOKS[design.look].title}’s colours again
              </button>
            ) : null}
          </div>
        </fieldset>
      </DesignGroup>

      <DesignGroup {...group('background')}>
        <fieldset
          disabled={readOnly}
          className="m-0 border-0 p-0"
          data-page-backgrounds
        >
          <legend className={top}>Background</legend>
          <p className={`${hint} mb-3`}>
            Drawn behind your sections, in your colours. Cards keep their own.
          </p>
          <div className="flex flex-col gap-2">
            {PAGE_BACKGROUNDS.map((one) => (
              <Choice
                key={one.id}
                name="design-background"
                value={one.id}
                checked={background === one.id}
                onChange={() => {
                  if (picture) setLastPicture(picture);
                  if (corner) setLastCorner(corner);
                  setPicking(false);
                  setOwnLayers(false);
                  onDesign(withPageBackground(design, one.id, lastCorner));
                }}
              >
                <span className="font-semibold">{one.label}</span>
                <span className={hint}>{one.hint}</span>
              </Choice>
            ))}
            <Choice
              name="design-background"
              value="picture"
              checked={background === 'picture'}
              onChange={() => {
                if (corner) setLastCorner(corner);
                setOwnLayers(false);
                if (lastPicture)
                  onDesign(
                    withPagePicture(design, lastPicture.src, lastPicture)
                  );
                else setPicking(true);
              }}
            >
              <span className="font-semibold">A picture</span>
              <span className={hint}>
                One of ours or your own, under your page colour so words stay
                readable.
              </span>
            </Choice>
            <Choice
              name="design-background"
              value="layers"
              checked={background === 'layers'}
              onChange={() => {
                setPicking(false);
                onDesign(withPageLayers(design, startingLayers(design)));
                // A list that's the ready-made dots and a glow still reads
                // as that, so open the list as the creator's own.
                setOwnLayers(true);
              }}
            >
              <span className="font-semibold">Your own layers</span>
              <span className={hint}>
                Patterns, glows and a picture together, such as dots over a glow
                from one corner.
              </span>
            </Choice>
          </div>
          {background === 'layers' && layers ? (
            <div className="mt-4 ml-8" data-page-layers>
              <PictureUploads.Provider value={upload ?? null}>
                <SettingsFields
                  fields={[BACKGROUND_LAYERS_SETTING]}
                  values={{ type: 'layers', layers }}
                  disabled={readOnly}
                  path="background."
                  onChange={(values) => {
                    const next = Array.isArray(values.layers)
                      ? (values.layers as BackgroundLayer[])
                      : [];
                    onDesign(
                      next.length
                        ? withPageLayers(design, next)
                        : withPageBackground(design, 'plain')
                    );
                  }}
                />
              </PictureUploads.Provider>
            </div>
          ) : null}
          {background === 'picture' ? (
            <div className="mt-4 ml-8 flex flex-col gap-4" data-page-picture>
              <fieldset className="m-0 border-0 p-0" data-ready-pictures>
                <legend className={`${legend} mb-2`}>Pick one of ours</legend>
                <div className="grid grid-cols-3 gap-2">
                  {BACKGROUND_PICTURES.map((one) => (
                    <label
                      key={one.id}
                      className="relative"
                      data-ready-picture={one.id}
                    >
                      <input
                        type="radio"
                        name="design-ready-picture"
                        value={one.id}
                        checked={ready === one.id}
                        onChange={() => {
                          setPicking(false);
                          onDesign(
                            withPagePicture(
                              design,
                              backgroundPictureAddress(one.id),
                              picture ?? lastPicture
                            )
                          );
                        }}
                        className="peer sr-only"
                      />
                      <span className={tile}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a small file of the app's own */}
                        <img
                          src={backgroundPictureSmall(one.id)}
                          alt=""
                          width={320}
                          height={200}
                          loading="lazy"
                          className="aspect-[8/5] w-full rounded-[10px] object-cover"
                        />
                        <span className="text-app-small font-semibold">
                          {one.label}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {picture && !ready ? (
                // eslint-disable-next-line @next/next/no-img-element -- the creator's own upload, shown small
                <img
                  src={picture.src}
                  alt="Your background picture"
                  className="border-lv-line rounded-app-md h-20 w-32 border object-cover"
                />
              ) : null}
              {upload && !readOnly ? (
                <div className="flex flex-col gap-2">
                  <p className={hint}>
                    Or upload your own JPEG, PNG or WebP picture. A big one is
                    made smaller first.
                  </p>
                  <PictureUpload
                    name="background"
                    label={
                      picture && !ready ? 'Another picture' : 'Your picture'
                    }
                    upload={upload}
                    onUploaded={(src) => {
                      setPicking(false);
                      onDesign(
                        withPagePicture(design, src, picture ?? lastPicture)
                      );
                    }}
                  />
                </div>
              ) : null}
              {picture ? (
                <>
                  <fieldset className="m-0 border-0 p-0">
                    <legend className={legend}>Page colour over it</legend>
                    <p className={`${hint} mb-2`}>
                      It never gets so light that words are hard to read.
                    </p>
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      {PICTURE_COVERS.map((one) => (
                        <Choice
                          key={one.id}
                          name="design-picture-cover"
                          value={one.id}
                          checked={pictureCover(design) === one.id}
                          onChange={() =>
                            onDesign(withPictureCover(design, one.id))
                          }
                        >
                          <span className="font-semibold">{one.label}</span>
                        </Choice>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="m-0 border-0 p-0">
                    <legend className={legend}>Which part shows</legend>
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      {PICTURE_POSITIONS.map((one) => (
                        <Choice
                          key={one.id}
                          name="design-picture-position"
                          value={one.id}
                          checked={picture.position === one.id}
                          onChange={() =>
                            onDesign(withPicturePosition(design, one.id))
                          }
                        >
                          <span className="font-semibold">{one.label}</span>
                        </Choice>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="m-0 border-0 p-0">
                    <legend className={legend}>Fade from</legend>
                    <p className={`${hint} mb-2`}>
                      The page colour is strongest on this side, so more of the
                      picture shows on the other. Put your words on this side.
                    </p>
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      {PICTURE_FADES.map((one) => (
                        <Choice
                          key={one.id}
                          name="design-picture-fade"
                          value={one.id}
                          checked={pictureFade(design) === one.id}
                          onChange={() =>
                            onDesign(withPictureFade(design, one.id))
                          }
                        >
                          <span className="font-semibold">{one.label}</span>
                        </Choice>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="m-0 border-0 p-0">
                    <legend className={legend}>Soften the picture</legend>
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      {PICTURE_BLURS.map((one) => (
                        <Choice
                          key={one.id}
                          name="design-picture-blur"
                          value={one.id}
                          checked={pictureBlur(design) === one.id}
                          onChange={() =>
                            onDesign(withPictureBlur(design, one.id))
                          }
                        >
                          <span className="font-semibold">{one.label}</span>
                        </Choice>
                      ))}
                    </div>
                  </fieldset>
                </>
              ) : null}
            </div>
          ) : null}
          {angle !== undefined ? (
            <>
              <fieldset className="mt-4 ml-8 border-0 p-0">
                <legend className={legend}>Which way it runs</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {GRADIENT_ANGLES.map((one) => (
                    <Choice
                      key={one.angle}
                      name="design-gradient-angle"
                      value={String(one.angle)}
                      checked={angle === one.angle}
                      onChange={() =>
                        onDesign(withGradientAngle(design, one.angle))
                      }
                    >
                      <span className="font-semibold">{one.label}</span>
                    </Choice>
                  ))}
                </div>
              </fieldset>
              <label className="mt-3 ml-8 flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  data-gradient-move
                  checked={moves === true}
                  onChange={(event) =>
                    onDesign(withGradientMove(design, event.target.checked))
                  }
                  className="mt-0.5 size-5 shrink-0"
                />
                <span className="flex flex-col">
                  <span className="font-semibold">
                    Drift across once as the page opens
                  </span>
                  <span className={hint}>
                    Under five seconds, and never for visitors who ask for less
                    motion.
                  </span>
                </span>
              </label>
            </>
          ) : null}
          {twinkles !== undefined ? (
            <label className="mt-3 ml-8 flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                data-stars-twinkle
                checked={twinkles}
                onChange={(event) =>
                  onDesign(withStarsTwinkle(design, event.target.checked))
                }
                className="mt-0.5 size-5 shrink-0"
              />
              <span className="flex flex-col">
                <span className="font-semibold">Twinkle as the page opens</span>
                <span className={hint}>
                  Under five seconds, and never for visitors who ask for less
                  motion.
                </span>
              </span>
            </label>
          ) : null}
          {drift ? (
            <fieldset className="mt-4 ml-8 border-0 p-0" data-background-drift>
              <legend className={legend}>Drift</legend>
              <p className={`${hint} mb-2`}>
                Keeps moving slowly, with a button to pause it. Always still for
                visitors who ask for less motion.
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {BACKGROUND_DRIFTS.map((one) => (
                  <Choice
                    key={one.id}
                    name="design-background-drift"
                    value={one.id}
                    checked={drift === one.id}
                    onChange={() =>
                      onDesign(withBackgroundDrift(design, one.id))
                    }
                  >
                    <span className="font-semibold">{one.label}</span>
                  </Choice>
                ))}
              </div>
              {driftSpeed && drift !== 'none' ? (
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                  {DRIFT_SPEED_CHOICES.map((one) => (
                    <Choice
                      key={one.id}
                      name="design-background-drift-speed"
                      value={one.id}
                      checked={driftSpeed === one.id}
                      onChange={() =>
                        onDesign(withBackgroundDrift(design, drift, one.id))
                      }
                    >
                      <span className="font-semibold">{one.label}</span>
                    </Choice>
                  ))}
                </div>
              ) : null}
            </fieldset>
          ) : null}
          {corner ? (
            <fieldset className="mt-4 ml-8 border-0 p-0">
              <legend className={legend}>Where the glow starts</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {GLOW_CORNERS.map((one) => (
                  <Choice
                    key={one.id}
                    name="design-glow-corner"
                    value={one.id}
                    checked={corner === one.id}
                    onChange={() => onDesign(withGlowCorner(design, one.id))}
                  >
                    <span className="font-semibold">{one.label}</span>
                  </Choice>
                ))}
              </div>
            </fieldset>
          ) : null}
        </fieldset>
      </DesignGroup>

      <DesignGroup
        {...group(
          'fonts',
          typeScaleNotes.length > 0 ||
            Object.keys(pageFontWarnings(design)).length > 0
        )}
      >
        <FontFields
          design={design}
          readOnly={readOnly}
          upload={uploadFont}
          onDesign={onDesign}
        />

        {/* The page's own text styles (ui#465, app#1142): one each for
            titles, subtitles, body, small print and buttons. A group, not a
            fieldset, as Every section below; inside the Fonts group (#706),
            which a warning on one of them opens. */}
        <div
          role="group"
          aria-labelledby="design-text-styles"
          className="flex flex-col"
          data-design-text-styles
        >
          <p id="design-text-styles" className={legend}>
            Text styles
          </p>
          <p className={`${hint} mb-3`}>
            How every section’s titles, subtitles, words, small print and
            buttons look. A section can pick another or change it on its Style
            tab.
          </p>
          <SettingNote.Provider
            value={(path) => {
              const warning = typeScaleNotes.find(
                (one) => one.setting === path
              );
              return warning
                ? { tone: 'warning', text: warning.message }
                : null;
            }}
          >
            <SettingsFields
              fields={TYPE_SCALE_SETTINGS}
              values={typeScale}
              disabled={readOnly}
              path="typeScale."
              onChange={(values) =>
                onDesign(withTypeScale(withTypeScale(design, null), values))
              }
            />
          </SettingNote.Provider>
          {Object.keys(typeScale).length ? (
            <button
              type="button"
              className={buttonClasses('quiet', 'mt-3 self-start px-3')}
              onClick={() => onDesign(withTypeScale(design, null))}
              disabled={readOnly}
              data-design-text-styles-reset
            >
              Back to the look’s own
            </button>
          ) : lookScale ? (
            <button
              type="button"
              className={buttonClasses('quiet', 'mt-3 self-start px-3')}
              onClick={() => onDesign(withTypeScale(design, lookScale))}
              disabled={readOnly}
              data-design-text-styles-start
            >
              Start from the look’s styles
            </button>
          ) : null}
        </div>
      </DesignGroup>

      <DesignGroup {...group('movement')}>
        <fieldset
          disabled={readOnly}
          className="m-0 border-0 p-0"
          data-design-motion
        >
          <legend className={top}>Movement</legend>
          <p className={`${hint} mb-3`}>
            Always still for visitors who ask their device for less motion.
          </p>
          <fieldset className="m-0 mb-4 border-0 p-0" data-design-entrance>
            <legend className={`${legend} mb-2`}>How sections appear</legend>
            <div className="flex flex-col gap-2">
              {DESIGN_ENTRANCES.map((one) => (
                <Choice
                  key={one.id}
                  name="design-entrance"
                  value={one.id}
                  checked={entrance === one.id}
                  onChange={() => onDesign(withEntrance(design, one.id))}
                >
                  <span className="font-semibold">{one.label}</span>
                  <span className={hint}>{one.hint}</span>
                </Choice>
              ))}
            </div>
          </fieldset>
          <fieldset className="m-0 border-0 p-0" data-design-hover>
            <legend className={`${legend} mb-2`}>
              Links and cards under the pointer
            </legend>
            <div className="flex flex-col gap-2">
              {DESIGN_HOVERS.map((one) => (
                <Choice
                  key={one.id}
                  name="design-hover"
                  value={one.id}
                  checked={hover === one.id}
                  onChange={() => onDesign(withHover(design, one.id))}
                >
                  <span className="font-semibold">{one.label}</span>
                  <span className={hint}>{one.hint}</span>
                </Choice>
              ))}
            </div>
          </fieldset>
          {/* The page's other motion choices, as ui words them (ui#317). */}
          {DESIGN_MOTION_CHOICES.map((choice) => (
            <fieldset
              key={choice.name}
              className="m-0 mt-4 border-0 p-0"
              data-design-motion-choice={choice.name}
            >
              <legend className={`${legend} mb-1`}>{choice.label}</legend>
              <p className={`${hint} mb-2`}>{choice.help}</p>
              <div className="flex flex-col gap-2">
                {choice.options.map((one) => (
                  <Choice
                    key={one.id}
                    name={`design-${choice.name}`}
                    value={one.id}
                    checked={designMotionChoice(design, choice.name) === one.id}
                    onChange={() =>
                      onDesign(withMotionChoice(design, choice.name, one.id))
                    }
                  >
                    <span className="font-semibold">{one.label}</span>
                  </Choice>
                ))}
              </div>
            </fieldset>
          ))}
        </fieldset>
      </DesignGroup>

      <DesignGroup {...group('layout')}>
        <fieldset
          disabled={readOnly}
          className="m-0 border-0 p-0"
          data-design-frame
        >
          <legend className={legend}>Layout on tablets and computers</legend>
          <p className={`${hint} mb-3`}>
            Where your profile sits. On phones, everything is one column unless
            you arranged it.
          </p>
          <div className="flex flex-col gap-2">
            {FRAMES.map((one) => (
              <Choice
                key={one.value}
                name="design-frame"
                value={one.value}
                checked={frame === one.value}
                onChange={() => onFrame(one.value)}
              >
                <span className="font-semibold">{one.label}</span>
                <span className={hint}>{one.hint}</span>
              </Choice>
            ))}
          </div>
        </fieldset>

        <fieldset
          disabled={readOnly}
          className="m-0 border-0 p-0"
          data-design-rows
        >
          <legend className={legend}>Rows of the page</legend>
          <p className={`${hint} mb-3`}>
            For a page with your profile beside the rest. Even rows make a page
            of tiles: small squares, wide and tall ones, lined up.
          </p>
          <div className="flex flex-col gap-2">
            {DESIGN_ROWS.map((one) => (
              <Choice
                key={one.id}
                name="design-rows"
                value={one.id}
                checked={rows === one.id}
                onChange={() => onDesign(withRows(design, one.id))}
              >
                <span className="font-semibold">{one.label}</span>
                <span className={hint}>{one.hint}</span>
              </Choice>
            ))}
          </div>
        </fieldset>

        {severalPages ? (
          <fieldset
            disabled={readOnly}
            className="m-0 border-0 p-0"
            data-design-menu
          >
            <legend className={legend}>Menu between your pages</legend>
            <p className={`${hint} mb-3`}>
              On every page of your site. Preview shows it with your own pages.
            </p>
            <div className="flex flex-col gap-2">
              {DESIGN_MENUS.map((one) => (
                <Choice
                  key={one.id}
                  name="design-menu"
                  value={one.id}
                  checked={designMenu(design) === one.id}
                  onChange={() => onDesign(withMenu(design, one.id))}
                >
                  <span className="font-semibold">{one.label}</span>
                  <span className={hint}>{one.hint}</span>
                </Choice>
              ))}
            </div>
          </fieldset>
        ) : null}

        {/* Arranging belongs with the layout it depends on (#551): the frame
          above switches it on, and the rows and width around it decide how
          an arrangement shows. The board itself opens in the preview. */}
        {onArrange ? (
          <div
            role="group"
            aria-labelledby="design-arrange"
            className="flex flex-col"
            data-design-arrange
          >
            <p id="design-arrange" className={legend}>
              Arrange sections
            </p>
            <p className={`${hint} mb-3`} data-design-arrange-hint>
              {frame === 'beside'
                ? 'Choose a section in the preview, then drag the crossed arrows on its bar to move it, its corner to resize it, or press a size under it. Each screen size keeps its own arrangement. The board below also has Undo, Start over and Profile on top.'
                : 'With one column, sections follow their order in the list. Pick “Profile beside the rest” above to move sections and set their sizes.'}
            </p>
            <button
              type="button"
              className={buttonClasses(
                arranging ? 'primary' : 'outline',
                'self-start'
              )}
              aria-pressed={arranging}
              disabled={readOnly || frame !== 'beside'}
              onClick={onArrange}
              data-design-arrange-toggle
            >
              {arranging ? 'Done arranging' : 'Arrange sections'}
            </button>
          </div>
        ) : null}

        {/* A group, not a fieldset: inside a fieldset, the rows' size
          container (SettingsFields) lost its height once a value changed,
          so every slider vanished. */}
        <div
          role="group"
          aria-labelledby="design-sizing"
          className="flex flex-col"
          data-design-sizing
        >
          <p id="design-sizing" className={legend}>
            Size and spacing
          </p>
          <p className={`${hint} mb-3`}>
            For every page. Custom takes an exact number of pixels.
          </p>
          <SizeFields
            // Drawn afresh for another look, which brings its own corners,
            // and for "Back to the usual sizes", so an open Custom closes.
            key={`${design.look} ${sizesReset}`}
            design={design}
            frame={frame}
            disabled={readOnly}
            onDesign={onDesign}
          />
          {Object.keys(sizing).length ? (
            <button
              type="button"
              className={buttonClasses('quiet', 'mt-3 self-start px-3')}
              onClick={() => {
                setSizesReset((times) => times + 1);
                onDesign(withoutSizing(design));
              }}
              disabled={readOnly}
              data-design-sizing-reset
            >
              Back to the usual sizes
            </button>
          ) : null}
        </div>
      </DesignGroup>

      {/* Every section's look (#770): ui's own fields, the ones a
          section's Style tab shows, set once for the page. A group, not a
          fieldset, as Size and spacing above. Folded (#706), a warning on
          one of its settings opens it. */}
      <DesignGroup {...group('every-section', everySectionWarnings.length > 0)}>
        <div
          role="group"
          aria-labelledby="design-every-section"
          className="flex flex-col"
          data-design-every-section
        >
          <p id="design-every-section" className={top}>
            Every section
          </p>
          <p className={`${hint} mb-3`}>
            One shadow, card, button and badge look for all your sections. A
            section with its own on its Style tab keeps it.
          </p>
          <SettingNote.Provider
            value={(path) => {
              const warning = everySectionWarnings.find(
                (one) => `sectionDefaults.${one.setting}` === path
              );
              return warning
                ? { tone: 'warning', text: warning.message }
                : null;
            }}
          >
            <SettingsFields
              fields={PAGE_SECTION_DEFAULT_SETTINGS}
              values={everySection}
              disabled={readOnly}
              path="sectionDefaults."
              onChange={(values) =>
                onDesign(
                  withPageSectionDefaults(design, values, { typing: true })
                )
              }
            />
          </SettingNote.Provider>
          {Object.keys(everySection).length ? (
            <button
              type="button"
              className={buttonClasses('quiet', 'mt-3 self-start px-3')}
              onClick={() => onDesign(withPageSectionDefaults(design, {}))}
              disabled={readOnly}
              data-design-every-section-reset
            >
              Back to each section’s own
            </button>
          ) : null}
        </div>
      </DesignGroup>

      <DesignGroup {...group('custom-style')}>
        <fieldset
          disabled={readOnly}
          className="m-0 border-0 p-0"
          data-design-custom-style
        >
          <legend className={top}>Custom style</legend>
          <SettingsFields
            // ui's own field and its help; the legend already says what it is.
            // words-ok: CSS. Someone who writes it has to know which code it is.
            fields={[
              { ...PAGE_CUSTOM_STYLE_SETTING, label: 'Your own code (CSS)' },
            ]}
            values={design.customCss ? { customCss: design.customCss } : {}}
            disabled={readOnly}
            onChange={(values) =>
              onDesign(withCustomCss(design, values.customCss))
            }
          />
        </fieldset>
      </DesignGroup>
    </div>
  );
}

/**
 * A colour picker with a row of ready colours under it: one tap sets one
 * (#3, #18). The ready colour in use shows pressed.
 */
/**
 * The colour of words set apart (the reference page rebuild): the words a
 * creator marks in a heading or title. Left unset they keep the words' own
 * colour. A colour that wouldn't read on the page isn't kept, and says why.
 */
function HighlightColorField({
  design,
  fallback,
  readOnly,
  onDesign,
}: {
  design: PageDesign;
  fallback: string;
  readOnly: boolean;
  onDesign: (design: PageDesign) => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const own = designHighlightColor(design);
  const shades = highlightShades(design);
  return (
    <div className="flex flex-col gap-2" data-design-highlight-colour>
      <ColorField
        id="design-highlight"
        label="Words set apart"
        value={own ?? undefined}
        fallback={fallback}
        presets={[]}
        presetsLabel="Ready colours for words set apart"
        onChange={(hex) => {
          const problem = highlightColorProblem(design, hex);
          if (problem) {
            setRefused(
              `${hex} reads at ${problem.ratio} to 1 on your ${design.scheme === 'auto' ? `${problem.version} ` : ''}page, and words set apart need ${problem.needed} to 1. Try a ${problem.version === 'dark' ? 'lighter' : 'darker'} shade.`
            );
            return;
          }
          setRefused(null);
          onDesign(withHighlightColor(design, hex));
        }}
        note={
          refused ??
          (own
            ? shades.length
              ? `Titles show it as you picked it. Small words use ${shades.map(({ shade, version }) => (design.scheme === 'auto' ? `${shade} (${version})` : shade)).join(' and ')}, a shade of it that’s easier to read.`
              : undefined
            : 'The words you set apart in headings take their own colour until you pick one.')
        }
        noteAction={
          own && !readOnly ? (
            <button
              type="button"
              className={buttonClasses('quiet', 'self-start px-3')}
              onClick={() => {
                setRefused(null);
                onDesign(withHighlightColor(design, null));
              }}
            >
              Use the words’ own colour
            </button>
          ) : null
        }
      />
    </div>
  );
}

/** The words for each heading colour in the Design tab (#3). */
const HEADING_COLOR_WORDS: Record<
  HeadingColorKind,
  { label: string; plural: string; unset: string; reset: string }
> = {
  heading: {
    label: 'Headings',
    plural: 'headings',
    unset:
      'Your name and section titles take the text colour until you pick one.',
    reset: 'Use the text colour for headings',
  },
  subheading: {
    label: 'Subheadings',
    plural: 'subheadings',
    unset:
      'Titles inside sections, like a card’s or a question’s, take the text colour until you pick one.',
    reset: 'Use the text colour for subheadings',
  },
};

/**
 * A colour for the page's headings (#3): `heading` for the creator's name
 * and section titles, `subheading` for the titles inside sections. Left
 * unset they keep the text colour. A heading given its own colour, and one
 * on a card with its own fill, a coloured band or a section with its own
 * colours, keeps that. A colour that wouldn't read isn't kept, and says why.
 */
function HeadingColorField({
  kind,
  design,
  version,
  fallback,
  readOnly,
  onDesign,
}: {
  kind: HeadingColorKind;
  design: PageDesign;
  /** On a page that follows the device, the version being changed. */
  version: DesignVersion;
  fallback: string;
  readOnly: boolean;
  onDesign: (design: PageDesign) => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const own = designHeadingColor(design, kind, version);
  const words = HEADING_COLOR_WORDS[kind];
  return (
    <div className="flex flex-col gap-2" data-design-heading-colour={kind}>
      <ColorField
        id={`design-${kind}-colour`}
        label={words.label}
        value={own ?? undefined}
        fallback={fallback}
        presets={[]}
        presetsLabel={`Ready colours for ${words.plural}`}
        onChange={(hex) => {
          const problem = headingColorProblem(design, hex, version);
          if (problem) {
            setRefused(
              `${hex} reads at ${problem.ratio} to 1 on your ${design.scheme === 'auto' ? `${problem.version} ` : ''}page, and ${words.plural} need ${problem.needed} to 1. Try a ${problem.version === 'dark' ? 'lighter' : 'darker'} shade.`
            );
            return;
          }
          setRefused(null);
          onDesign(withHeadingColor(design, kind, hex, version));
        }}
        note={refused ?? (own ? undefined : words.unset)}
        noteAction={
          own && !readOnly ? (
            <button
              type="button"
              className={buttonClasses('quiet', 'self-start px-3')}
              onClick={() => {
                setRefused(null);
                onDesign(withHeadingColor(design, kind, null, version));
              }}
            >
              {words.reset}
            </button>
          ) : null
        }
      />
    </div>
  );
}

/**
 * One of the Design tab's colours: the browser's picker, a box for its
 * code (brand colours usually come as one, #247), ready colours, and an
 * optional note under it with a button to act on it.
 */
function ColorField({
  id,
  label,
  value,
  fallback,
  presets,
  presetsLabel,
  onChange,
  note,
  noteAction,
}: {
  id: string;
  label: string;
  value: string | undefined;
  fallback: string;
  presets: readonly { name: string; hex: string }[];
  presetsLabel: string;
  onChange: (hex: string) => void;
  /** A line under the colour: what the page did with it. */
  note?: string;
  noteAction?: ReactNode;
}) {
  const hex = (value && colorHex(value)) || fallback;
  // What's typed in the code box, until it's left or Enter is pressed.
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const noteId = `${id}-note`;
  const errorId = `${id}-code-error`;
  const commit = () => {
    if (typed === null) return;
    const code = hexCode(typed);
    if (!code) {
      setWrong(true);
      return;
    }
    setTyped(null);
    if (code !== hex.toLowerCase()) onChange(code);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="color"
          value={hex}
          aria-describedby={note ? noteId : undefined}
          onChange={(event) => {
            setTyped(null);
            setWrong(false);
            onChange(event.target.value);
          }}
          className="border-lv-line-strong rounded-app-md size-12 shrink-0 cursor-pointer border bg-transparent p-1 disabled:cursor-default"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={id} className="font-semibold">
            {label}
          </label>
          <input
            type="text"
            aria-label={`${label}: colour code`}
            autoComplete="off"
            spellCheck={false}
            maxLength={16}
            value={typed ?? hex}
            aria-invalid={wrong || undefined}
            aria-describedby={
              [wrong ? errorId : '', note ? noteId : ''].join(' ').trim() ||
              undefined
            }
            data-color-code={id}
            onChange={(event) => {
              setTyped(event.target.value);
              setWrong(false);
            }}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              commit();
            }}
            className="border-lv-line-strong bg-lv-surface text-lv-text hover:border-lv-link aria-invalid:border-lv-danger rounded-app-md text-app-small min-h-app-control w-32 border px-2 font-mono transition-colors disabled:cursor-default"
          />
        </div>
      </div>
      {wrong ? (
        <p
          id={errorId}
          className="text-lv-danger text-app-small m-0 font-semibold"
        >
          That isn’t a colour code. Use one like #fde047.
        </p>
      ) : null}
      {presets.length ? (
        <div
          role="group"
          aria-label={presetsLabel}
          data-color-presets={id}
          className="flex flex-wrap gap-2"
        >
          {presets.map((preset) => {
            const on = preset.hex.toLowerCase() === hex.toLowerCase();
            return (
              <Tip key={preset.hex}>
                <button
                  type="button"
                  aria-label={preset.name}
                  aria-pressed={on}
                  onClick={() => {
                    setTyped(null);
                    setWrong(false);
                    onChange(preset.hex);
                  }}
                  className={`border-lv-line size-8 cursor-pointer rounded-full border transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:hover:scale-100 motion-reduce:transition-none motion-reduce:hover:scale-100 ${
                    on
                      ? 'ring-lv-text ring-offset-lv-surface ring-2 ring-offset-2'
                      : ''
                  }`}
                  style={{ background: preset.hex }}
                />
              </Tip>
            );
          })}
        </div>
      ) : null}
      {note ? (
        <p id={noteId} className={hint} data-color-note={id}>
          {note}
        </p>
      ) : null}
      {noteAction}
    </div>
  );
}

/**
 * The layers a creator starts their own list from: the list they have, or
 * faint dots over their picture, or the ready-made dots and a glow.
 */
function startingLayers(design: PageDesign): BackgroundLayer[] {
  const layers = designLayers(design);
  if (layers) return layers;
  const picture = designPicture(design);
  if (picture)
    return [
      { type: 'pattern', pattern: 'dots' },
      { ...picture, type: 'image' },
    ];
  const ready = PAGE_BACKGROUNDS.find((one) => one.id === 'dots-glow');
  return ready?.background?.type === 'layers'
    ? (structuredClone(ready.background.layers) as BackgroundLayer[])
    : [];
}

function Choice({
  name,
  value,
  checked,
  onChange,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="mt-0.5 size-5 shrink-0"
      />
      <span className="flex flex-col">{children}</span>
    </label>
  );
}
