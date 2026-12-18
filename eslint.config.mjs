import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  { rules: { '@next/next/no-html-link-for-pages': 'off' } },
  // Heavy animation, 3D and scroll libraries stay off the critical path: they may be imported only
  // in a lazily loaded file (an island's Interactive.tsx, or *.lazy.tsx) shown through WhenVisible.
  // docs/SECTIONS.md, "Motion".
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/Interactive.tsx', 'src/**/*.lazy.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'gsap',
                'gsap/*',
                '@gsap/*',
                'motion',
                'motion/*',
                'framer-motion',
                'three',
                'three/*',
                '@react-three/*',
                'lenis',
                'lenis/*',
                'lottie-web',
                '@lottiefiles/*',
              ],
              message:
                'Import animation, 3D and scroll libraries only in a lazily loaded file (Interactive.tsx or *.lazy.tsx) shown through WhenVisible: docs/SECTIONS.md, "Motion".',
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    '.next/**',
    '.cache/**',
    '.local/**',
    '.vercel/**',
    '.agents/**',
    'playwright-report/**',
    'test-results/**',
    'src/payload-types.ts',
    'src/migrations/**',
    'src/app/(payload)/admin/importMap.js',
    'next-env.d.ts',
    // Code the upgrade rehearsal copies into an older release's site (rehearsal/README.md).
    'rehearsal/fixture/**',
  ]),
])
