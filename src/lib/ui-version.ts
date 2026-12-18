import ui from '@levuche/ui/package.json' with { type: 'json' };

/**
 * The @levuche/ui this build draws pages with, as its package.json says
 * (`0.28.0`). Kept on each published version (versions.ui_version,
 * migration 0055, app#1177), so a version shows which ui it went out with.
 */
export const UI_VERSION: string = ui.version;
