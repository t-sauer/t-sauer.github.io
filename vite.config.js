import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import handlebars from 'vite-plugin-handlebars';

export default defineConfig({
  // Pages of the site, resolved relative to the project root.
  input: {
    main: 'index.html',
    404: '404.html',
    imprint: 'imprint.html',
    privacy: 'privacy.html',
  },
  plugins: [
    handlebars({
      partialDirectory: resolve(import.meta.dirname, 'partials'),
    }),
  ],
});
