'use client';

import type { SettingField } from '@levuche/ui';
import { useContext } from 'react';
import { ChoiceControl } from './settings/choice';
import { ClipControl, isClipField } from './settings/clip';
import {
  FontControl,
  isSectionFontField,
  isTextStyleFontField,
  TextStyleFontControl,
} from './settings/font';
import { ColourControl } from './settings/colour';
import { DateTimeControl } from './settings/date-time';
import { GroupControl } from './settings/group';
import { ListControl } from './settings/list';
import { LongTextControl } from './settings/long-text';
import { NumberControl } from './settings/number';
import type { ControlProps } from './settings/parts';
import { dependsOn, fieldShows } from '@/lib/field-shows';
import { PictureControl } from './settings/picture';
import { SettingNote, type NoteFor } from './settings/setting-note';
import { TextControl } from './settings/text';
import { ToggleControl } from './settings/toggle';

export { ClipUploads, type UploadClip } from './settings/clip';
export {
  PictureUpload,
  PictureUploads,
  type UploadPicture,
} from './settings/picture';

/*
 * A section's settings panel, drawn from its @levuche/ui settings: one row
 * per field, with lists and groups drawn the same way inside. Each kind of
 * control has its own file in ./settings/; this one only picks which draws
 * a field. It only ever hands back the new values; the editor saves them.
 */

type Values = Record<string, unknown>;

export function SettingsFields({
  fields,
  values,
  onChange,
  disabled,
  unsetLabel,
  path = '',
}: {
  fields: readonly SettingField[];
  values: Values;
  onChange: (values: Values) => void;
  disabled?: boolean;
  /** The empty choice of a field with no default, as "As the section has it". */
  unsetLabel?: string;
  /** Where these fields sit in the section's settings, as "links.0.". */
  path?: string;
}) {
  const noteFor = useContext(SettingNote);
  return (
    // A container, so each row puts its label beside the control only where
    // the panel (not the window) is wide enough.
    <div className="@container flex flex-col gap-3">
      {fields.map((field) =>
        !fieldShows(field, fields, values) ? (
          // Hidden until the setting it depends on is set (#177); it keeps
          // its value. A part picked for it opens that setting instead.
          <div
            key={field.name}
            data-setting={path + field.name}
            data-shows-with={path + dependsOn(field, fields)}
            hidden
          />
        ) : (
          // Names the field by its path ("links.0.label"), so a click on that
          // part of the page can bring the editor to it.
          <div
            key={field.name}
            data-setting={path + field.name}
            className="contents"
          >
            <SettingControl
              field={field}
              value={values[field.name]}
              disabled={disabled}
              unsetLabel={unsetLabel}
              path={path + field.name}
              siblings={values}
              onChange={(value) => {
                const next = { ...values };
                if (value === undefined) delete next[field.name];
                else next[field.name] = value;
                onChange(next);
              }}
              onChangeWith={(value, others) => {
                const next = { ...values, ...others };
                if (value === undefined) delete next[field.name];
                else next[field.name] = value;
                onChange(next);
              }}
            />
            <FieldNote note={noteFor(path + field.name)} />
          </div>
        )
      )}
    </div>
  );
}

/**
 * The editor's line under a setting (#755): a note, a warning or a
 * problem, in words that say which. Read in place by a screen reader, after
 * the setting; it never moves focus or speaks by itself.
 */
function FieldNote({ note }: { note: ReturnType<NoteFor> }) {
  if (!note) return null;
  const lead =
    note.tone === 'problem'
      ? 'To fix: '
      : note.tone === 'warning'
        ? 'Check: '
        : '';
  return (
    <p
      data-setting-note={note.tone}
      className={`text-app-small m-0 ${note.tone === 'note' ? 'text-lv-text-2' : 'text-lv-text'}`}
    >
      {lead ? <strong>{lead}</strong> : null}
      {note.text}
    </p>
  );
}

/** Draws one field with the control for its type. */
export function SettingControl(props: ControlProps) {
  switch (props.field.type) {
    case 'text':
      return <TextControl {...props} />;
    case 'link':
      // A video background's clip (app#999) can be uploaded too.
      return isClipField(props.path) ? (
        <ClipControl {...props} />
      ) : (
        <TextControl {...props} />
      );
    case 'colour':
      return <ColourControl {...props} />;
    case 'picture':
      return <PictureControl {...props} />;
    case 'longText':
      return <LongTextControl {...props} />;
    case 'dateTime':
      return <DateTimeControl {...props} />;
    case 'number':
      return <NumberControl {...props} />;
    case 'toggle':
      return <ToggleControl {...props} />;
    case 'choice':
      // A section's fonts (app#1138) are picked with previews.
      return isSectionFontField(props.path, props.field) ? (
        <FontControl {...props} />
      ) : isTextStyleFontField(props.field) ? (
        <TextStyleFontControl {...props} />
      ) : (
        <ChoiceControl {...props} />
      );
    case 'group':
      return <GroupControl {...props} />;
    case 'list':
      return <ListControl {...props} />;
    default:
      return null;
  }
}
