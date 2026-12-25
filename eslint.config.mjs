import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Tooltips come only from Tip (src/components/app-ui/tooltip.tsx), so
  // their look and timing live in one place (app#929). A browser's own
  // title tooltip on a control is slow, unstyled and missing on keyboard
  // focus, so it goes through Tip too.
  {
    files: ['src/**/*.tsx'],
    ignores: [
      'src/components/app-ui/tooltip.tsx',
      'src/components/app-ui/tip-layer.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name=/^data-tip(-side|-keys|-rail)?$/]',
          message:
            'Wrap the control in <Tip> from @/components/app-ui/tooltip instead.',
        },
        {
          selector:
            'JSXOpeningElement[name.name=/^(button|a|summary|Link)$/] > JSXAttribute[name.name="title"]',
          message:
            'Give the control a tooltip with <Tip> from @/components/app-ui/tooltip, not title.',
        },
      ],
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    '.open-next/**',
    '.wrangler/**',
    'sites/.wrangler/**',
    'pictures/.wrangler/**',
    'sites/generated/**',
    'cloudflare-env.d.ts',
    'playwright-report/**',
    'test-results/**',
  ]),
]);
