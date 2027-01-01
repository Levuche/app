// Loaded before the app in the end-to-end tests (playwright.config.ts):
// gives it a D1 that waits its turn (e2e/patient-d1.mjs). OpenNext puts the
// local bindings on this global when next.config.ts runs, and
// getCloudflareContext reads them from there. The D1 also refuses a
// statement or a batch over selling and page tables together
// (src/test/selling-groups.ts).
import { groupedD1 } from '../src/test/selling-groups.ts';
import { patientD1 } from './patient-d1.mjs';

const CONTEXT = Symbol.for('__cloudflare-context__');
let context;

Object.defineProperty(globalThis, CONTEXT, {
  configurable: true,
  get: () => context,
  set(next) {
    context = next?.env?.DB
      ? {
          ...next,
          env: {
            ...next.env,
            DB: patientD1(groupedD1(next.env.DB)),
            // Who learns what (docs/COURSES.md), in a file of its own.
            LEARNING_DB:
              next.env.LEARNING_DB && patientD1(next.env.LEARNING_DB),
          },
        }
      : next;
  },
});
