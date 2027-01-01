# Third-party notices

## Next.js starter (MIT)

The project setup (TypeScript, ESLint, Prettier, PostCSS and Cloudflare
Workers configuration) is adapted from an MIT-licensed Next.js starter. Its notice, as the MIT License requires:

```
MIT License

Copyright (c) 2026 buildbase.app

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @vercel/og, satori and resvg (MPL-2.0), yoga (MIT), Geist (OFL-1.1)

The levuche.page Worker draws sharing pictures (#7) with the edge build of
@vercel/og that ships inside Next.js (`next/dist/compiled/@vercel/og`),
which bundles satori and resvg (Mozilla Public License 2.0), yoga (MIT)
and the Geist font (SIL Open Font License 1.1). `sites/build-og.mjs`
copies those files into the Worker unchanged apart from one line: the
fallback font is imported instead of fetched. Their source and licence
texts are in the `next` package on npm, in that folder.

## Inter and Sora (SIL Open Font License 1.1)

The app's fonts in `src/fonts/`: Inter, Copyright 2016 The Inter Project
Authors (https://github.com/rsms/inter), and Sora, Copyright 2019 The Sora
Project Authors (https://github.com/sora-xor/sora-font). Both under the SIL
Open Font License 1.1, whose full text is in `src/fonts/OFL-Inter.txt` and
`src/fonts/OFL-Sora.txt`.

## hls.js (Apache License 2.0)

The lesson player at play.levuche.page serves
[hls.js](https://github.com/video-dev/hls.js), its minified build and its
worker, as they come in the `hls.js` npm package, with one line added on top
that names it and its licence and without the line that points to a source
map. Copyright (c) 2017 Dailymotion (http://www.dailymotion.com). Parts are
derived from videojs-contrib-hls, Copyright (c) 2013-2015 Brightcove. Both are
licensed under the Apache License, Version 2.0, whose full text is at
https://www.apache.org/licenses/LICENSE-2.0. Their own notice is the `LICENSE`
file of that package.
