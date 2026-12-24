import { defineConfig } from 'vite';

// Browser proofs compare this stamp with the commit they claim to test.
const commit = /^[a-f0-9]{7,40}$/.test(process.env.VITE_BUILD_COMMIT || '') ? process.env.VITE_BUILD_COMMIT : '';
const buildStamp = { name: 'casa-build-stamp', transformIndexHtml: () => commit
  ? [{ tag: 'meta', attrs: { name: 'casa-build', content: commit }, injectTo: 'head' }] : [] };

export default defineConfig({
  plugins: [buildStamp],
  base: process.env.GITHUB_PAGES === '1' ? '/casa-hijama/' : '/',
});
