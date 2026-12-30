import type { SettingField } from '@levuche/ui';
import type { Say } from './say.ts';

/**
 * Settings with their names, help and choices in the person's language. Only
 * what is read changes: each field keeps its `name`, type and options, so
 * what is saved is the same in every language.
 */
export function sayFields(
  fields: readonly SettingField[],
  say: Say
): SettingField[] {
  return fields.map((field) => {
    const said: Record<string, unknown> = { ...field, label: say(field.label) };
    if (field.help) said.help = say(field.help);
    if ('itemLabel' in field && field.itemLabel)
      said.itemLabel = say(field.itemLabel);
    if ('optionLabels' in field && field.optionLabels)
      said.optionLabels = Object.fromEntries(
        Object.entries(field.optionLabels).map(([key, label]) => [
          key,
          say(String(label)),
        ])
      );
    if ('fields' in field && field.fields)
      said.fields = sayFields(field.fields, say);
    return said as unknown as SettingField;
  });
}
