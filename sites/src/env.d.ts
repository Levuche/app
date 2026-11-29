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
