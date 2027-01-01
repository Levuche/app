// The stylesheet sites/build-css.mjs builds, imported as text (the Text
// rule in sites/wrangler.jsonc).
declare module '*/generated/site.css' {
  const css: string;
  export default css;
}

// The picture drawer sites/build-og.mjs copies out of Next.js (#7): the
// edge build of @vercel/og, typed as Next.js types it.
declare module '*/generated/og/index.edge.js' {
  export { ImageResponse } from 'next/dist/compiled/@vercel/og/index.edge';
}

// The lesson player's files, as sites/build-player.mjs builds them.
declare module '*/generated/player.json' {
  const files: import('./play').PlayerFiles;
  export default files;
}

// The app's icons in public/, bundled into the sites Worker so every site
// address has them too (the Data and Text rules in sites/wrangler.jsonc).
// Next.js types *.ico, *.png and *.svg as its own image imports when its
// types are loaded, so render.tsx casts what it imports.
declare module '*/public/favicon.ico' {
  const data: ArrayBuffer;
  export default data;
}
declare module '*/public/apple-touch-icon.png' {
  const data: ArrayBuffer;
  export default data;
}
declare module '*/public/favicon.svg' {
  const text: string;
  export default text;
}
