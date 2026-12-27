/**
 * Font of the documents in the images, which are typeset in Times New Roman. Where it is not
 * installed (Android, Linux) we need a font with the same metrics, otherwise the texts would not fit
 * into the tables. The files are downloaded only in that case.
 *
 * The bundler of the consumer copies the files and replaces the URLs, so this works only in `next`.
 */
const latinUrl = new URL('@fontsource/tinos/files/tinos-latin-400-normal.woff2', import.meta.url)
  .href
const latinExtUrl = new URL(
  '@fontsource/tinos/files/tinos-latin-ext-400-normal.woff2',
  import.meta.url,
).href

const getFontFace = (url: string, unicodeRange: string) => `
@font-face {
  font-family: 'Form Image Serif';
  font-display: swap;
  src: local('Times New Roman'), local('TimesNewRomanPSMT'), url('${url}') format('woff2');
  unicode-range: ${unicodeRange};
}`

export default [
  getFontFace(latinExtUrl, 'U+0100-02BA'),
  getFontFace(latinUrl, 'U+0000-00FF, U+2000-206F'),
].join('\n')
