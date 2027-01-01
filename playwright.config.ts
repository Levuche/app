import { defineConfig, devices } from '@playwright/test';

// Only on the throwaway branch docs/ai-first-design, never to be merged: it
// draws the design sample of the AI chat screens and keeps the pictures.
export default defineConfig({
  testDir: './e2e',
  testMatch: 'ai-first.spec.ts',
  timeout: 120_000,
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
});
