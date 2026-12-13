# The app's own fonts

Variable woff2 files, served from the app itself by `next/font/local`
(`src/app/layout.tsx`), never from Google Fonts:

- `Inter.woff2`: Inter, weights 100 to 900, for everything people read or
  click (`font-app`).
- `Sora.woff2`: Sora, weights 100 to 800, for page and dialog titles only
  (`font-app-display`).

Both are under the SIL Open Font License 1.1 (`OFL-Inter.txt`,
`OFL-Sora.txt`). Fonts creators upload for their pages are something else:
`src/lib/fonts.ts`.
