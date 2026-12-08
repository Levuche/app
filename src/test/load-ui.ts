/*
 * Import this first in a test that reaches @levuche/ui or @levuche/kit, then import the
 * code under test with `await import(...)`: static imports are all read
 * before this file runs, so only later imports go through the hooks in
 * ui-hooks.mjs.
 */
import { register } from 'node:module';

register('./ui-hooks.mjs', import.meta.url);
