import { defineConfig } from 'vite';
import { win98Static } from './tools/win98-static';

export default defineConfig({
  // Relative base so the build works on GitHub Pages project sites.
  base: './',
  plugins: [
    win98Static({
      source: 'vendor/win98',
      mount: 'desktop',
      // Our application code lives outside vendor/ and is mounted where upstream packages live.
      overlays: [
        { mount: 'packages/centaury-sentinel', source: 'apps/centaury-sentinel' },
        { mount: 'packages/log-viewer', source: 'apps/log-viewer' },
        { mount: 'packages/forensics', source: 'apps/forensics' },
        { mount: 'packages/event-viewer', source: 'apps/event-viewer' },
        { mount: 'packages/netpanel', source: 'apps/netpanel' },
        // The one story file: a library shared by the apps above and by the game layer (not a registered app).
        { mount: 'packages/story', source: 'apps/story' },
        { mount: 'packages/terminal', source: 'apps/terminal' },
        { mount: 'packages/taskmanager', source: 'apps/taskmanager' },
        // The author's construction site (Stage 1). Only the pages and the cursed main page are served; the
        // abandoned horror drafts (and the images only they use) and the design sources are not.
        { mount: 'site', source: 'assets/website', exclude: /^(design|normal\/horror|normal\/images\/666)(\/|$)|\.vectorcraft$/ },
      ],
    }),
  ],
  build: { assetsDir: '_app' },
  test: { include: ['tests/**/*.test.ts'] },
} as import('vite').UserConfig & { test: unknown });
