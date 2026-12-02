'use client';

import type { SettingField } from '@levuche/ui';
import { ChoiceControl } from './settings/choice';
import { ColourControl } from './settings/colour';
import { DateTimeControl } from './settings/date-time';
import { GroupControl } from './settings/group';
import { ListControl } from './settings/list';
import { LongTextControl } from './settings/long-text';
import { NumberControl } from './settings/number';
import type { ControlProps } from './settings/parts';
import { dependsOn, fieldShows } from '@/lib/field-shows';
import { PictureControl } from './settings/picture';
import { TextControl } from './settings/text';
import { ToggleControl } from './settings/toggle';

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
              onChange={(value) => {
                const next = { ...values };
                if (value === undefined) delete next[field.name];
                else next[field.name] = value;
                onChange(next);
              }}
            />
          </div>
        )
      )}
    </div>
  );
}

/** Draws one field with the control for its type. */
export function SettingControl(props: ControlProps) {
  switch (props.field.type) {
    case 'text':
    case 'link':
      return <TextControl {...props} />;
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
      return <ChoiceControl {...props} />;
    case 'group':
      return <GroupControl {...props} />;
    case 'list':
      return <ListControl {...props} />;
    default:
      return null;
  }
}
