/*
 * Import this first in a test that draws one of the app's own components
 * (a .tsx file), then import the component with `await import(...)`, as with
 * load-ui.ts, which this includes. There's no browser here: draw it with
 * react-dom/server and read the HTML. What a press does is for e2e/.
 */
import { register } from 'node:module';
import './load-ui.ts';

register('./app-hooks.mjs', import.meta.url);
