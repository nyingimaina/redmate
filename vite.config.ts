import { defineConfig } from 'vite'
import { GAME_NAME } from './src/config'

// Replaces %GAME_NAME% in index.html at build/dev time so branding lives in src/config.ts only.
export default defineConfig({
  base: './', // the same build serves the app and a page in a sub-folder
  plugins: [{
    name: 'game-name',
    transformIndexHtml: (html) => html.replaceAll('%GAME_NAME%', GAME_NAME),
  }],
})
