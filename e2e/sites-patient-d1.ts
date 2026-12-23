import worker from '../sites/src/worker.ts';
import { patientD1 } from './patient-d1.mjs';

// The sites Worker as the end-to-end tests run it (playwright.config.ts):
// sites/src/worker.ts itself, with a D1 that waits its turn
// (e2e/patient-d1.mjs).
type Env = Parameters<typeof worker.fetch>[1];

const patient = (env: Env): Env => ({ ...env, DB: patientD1(env.DB) });

const patientWorker: typeof worker = {
  fetch: (request, env, ctx) => worker.fetch(request, patient(env), ctx),
  scheduled: (controller, env, ctx) =>
    worker.scheduled(controller, patient(env), ctx),
};

export default patientWorker;
