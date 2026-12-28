/*
 * Style presets (#730): a section's look saved under a name and picked on
 * other sections of the same kind on the same page. A preset holds the
 * section's Style-tab settings. Picking one writes them into the section's
 * own settings, so a page draws exactly what it drew before and never reads
 * a preset; changing the preset writes the change into every section that
 * follows it, except where a section has its own value (an override).
 *
 * Plain data, so it runs in the editor, on the server and in tests
 * (style-presets.test.ts). The table is style-preset-store.ts.
 */
import { blockPanel } from './blocks.ts';
import { sameJson } from './same-json.ts';
import { splitByPanel } from './setting-panels.ts';

/** Presets one page can hold. */
export const MAX_STYLE_PRESETS = 40;
/** A preset's name, in characters. */
export const MAX_PRESET_NAME = 40;

type Props = Record<string, unknown>;

/** A preset as the editor and agents see it. */
export interface StylePreset {
  id: string;
  name: string;
  /** The kind of section it fits: a @levuche/ui block id. */
  type: string;
  /** Its look: the Style-tab settings it sets. */
  props: Props;
  /** The sections that follow it, by id. */
  sections: string[];
  updatedAt: string;
}

/**
 * The settings a preset of `type` carries: everything on the section's
 * Style tab (its own look settings and the shared look), by name. Empty
 * for a section the editor doesn't offer.
 */
export function presetKeys(type: string): string[] {
  const panel = blockPanel(type);
  if (!panel) return [];
  const style = splitByPanel(panel.settings, panel.look).find(
    (tab) => tab.panel === 'style'
  );
  return style ? [...style.settings, ...style.look].map((f) => f.name) : [];
}

/** Whether a section of `type` can save or follow a preset. */
export const takesPresets = (type: string) => presetKeys(type).length > 0;

/** A section's look as a preset keeps it: only its Style-tab settings set. */
export function presetProps(type: string, props: Props): Props {
  const look: Props = {};
  for (const key of presetKeys(type))
    if (props[key] !== undefined) look[key] = props[key];
  return look;
}

/**
 * A section's settings once it picks `preset`: its words and links as they
 * were, and the preset's look in place of its own (a look setting the
 * preset leaves unset is unset here too).
 */
export function withPreset(type: string, props: Props, preset: Props): Props {
  const next: Props = { ...props };
  for (const key of presetKeys(type)) {
    if (preset[key] === undefined) delete next[key];
    else next[key] = preset[key];
  }
  return next;
}

/**
 * The look settings a section following `preset` sets its own way: the
 * ones the panel marks as changed here, each with a way back.
 */
export function overrides(type: string, props: Props, preset: Props) {
  return presetKeys(type).filter((key) => !sameJson(props[key], preset[key]));
}

/** A section's settings with `key` back to the preset's value. */
export function resetToPreset(props: Props, preset: Props, key: string) {
  const next: Props = { ...props };
  if (preset[key] === undefined) delete next[key];
  else next[key] = preset[key];
  return next;
}

/**
 * A following section's settings once its preset changes from `was` to
 * `now`: each look setting the section had as the preset had it takes the
 * new value; one it set its own way (an override) stays. Null when nothing
 * changes, so an untouched section isn't saved.
 */
export function followPreset(
  type: string,
  props: Props,
  was: Props,
  now: Props
): Props | null {
  let next: Props | null = null;
  for (const key of presetKeys(type)) {
    if (!sameJson(props[key], was[key]) || sameJson(was[key], now[key]))
      continue;
    next ??= { ...props };
    if (now[key] === undefined) delete next[key];
    else next[key] = now[key];
  }
  return next;
}

/** What's wrong with a preset's name, or null when it's fine. */
export function presetNameProblem(name: unknown): string | null {
  if (typeof name !== 'string' || !name.trim())
    return 'Give the saved look a name.';
  if (name.trim().length > MAX_PRESET_NAME)
    return `Keep the name under ${MAX_PRESET_NAME + 1} characters.`;
  return null;
}

/**
 * A name not yet used among `taken`: `name` itself, or "name 2", "name 3"…
 * for a preset copied to a page that already has one by that name.
 */
export function freeName(name: string, taken: ReadonlySet<string>) {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) {
    const suffix = ` ${n}`;
    const tried = name.slice(0, MAX_PRESET_NAME - suffix.length) + suffix;
    if (!taken.has(tried)) return tried;
  }
}

/** "Used by 3 sections", in creators' words. */
export const sectionCount = (count: number) =>
  count === 1 ? '1 section' : `${count} sections`;
