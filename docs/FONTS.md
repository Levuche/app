# Fonts

Creators get fonts in two ways:

- **Free catalogue fonts** (#1134): 75 families from Google Fonts,
  served by Levuche from its own Cloudflare domain. This page is about these.
- **Fonts they upload** (C11): see `app-data` and `src/lib/fonts.ts`.

The full plan, in five phases, is issue #1134 and its sub-issues.

## The catalogue

`scripts/fonts/families.json` lists the families, the scripts to cut them
into and the pairs (the 12 general pairs, then pairs for Hindi, Gujarati,
Bengali, Tamil, Arabic and Japanese). Every family
comes from [google/fonts](https://github.com/google/fonts) at the commit in
`ref`, so a build always starts from the same files. All of them are under
the SIL Open Font License (OFL), which lets Levuche serve them itself as long
as the licence goes with them; each family's `OFL.txt` is uploaded beside its
files.

`scripts/fonts/build.py` turns that list into:

| Output                         | What it is                                                                                                                                                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dist/fonts/<id>/<file>.woff2` | One WOFF2 per family, style and script (Latin, Latin-ext, Devanagari, Gujarati, Bengali, Tamil, Arabic), or per slice for Japanese. A variable font keeps its weight axis, so one file covers every weight. |
| `dist/fonts/<id>/OFL.txt`      | The family's licence                                                                                                                                                                                        |
| `src/lib/font-catalogue.json`  | Families, their faces with weight, style, `unicodeRange` and file, each family's `fallback` sizing, and the pairs. Committed.                                                                               |

File names end in a hash of their content, so a file never changes once it
is uploaded and can be cached for a year; a changed file gets a new name.
Each file has the `unicode-range` Google Fonts uses for its script, so a
browser downloads it only when the page has letters from that script.

Japanese has thousands of letters, so a Japanese family is cut the way
Google Fonts cuts it: into about 120 slices by how often each letter is
used, one file each (`...-japanese-<n>.<hash>.woff2`). A page downloads only
the slices its words touch, usually a few hundred KB. The slices are in
`scripts/fonts/cjk-slices.json`, copied from Google Fonts' CSS for Noto
Sans JP; a slice a family has no letters of is left out.

While a family loads, a page shows its words in a font every device has
(Arial, or Times New Roman for serif families and Courier New for monospace
ones), sized so the words take the same room and nothing moves when the
family arrives (#1139). The build measures each family's regular face for
that: `fallback` holds CSS `size-adjust` and the ascent, descent and line gap
overrides, in percent, and @levuche/ui writes them as a
`"<Family> Fallback"` @font-face rule. The device fonts' widths are in
`FALLBACKS` in `build.py`, measured from Liberation Sans, Serif and Mono,
which match those three letter for letter. To measure again without cutting
any files:

```sh
python3 scripts/fonts/build.py --measure
```

A variable font keeps its weight, width (`wdth`) and optical size (`opsz`)
axes (`KEPT_AXES` in `build.py`, #472); any other axis is pinned at its
default, which keeps files small. A family whose files would grow past
400 KB gives up an axis with `"pin"` in `families.json` (Merriweather pins
both). The catalogue says each family's `axes` beyond weight, and each file
that keeps width says its `stretch` range, so @levuche/ui writes
`font-stretch` in its @font-face rule and a text style can pick a width.
The browser sets optical size from the text size by itself. Each family
also lists the OpenType `features` a text style can turn on (`tnum`,
`onum`, `smcp`, `liga`, `dlig`), read from its regular face.
`--measure` writes the fallback sizing, axes and features without cutting
files; build a family again when its kept axes change.

## Adding or changing a family

1. Add it to `families.json` with its name exactly as Google Fonts spells it.
   A pair names its two families the same way.
2. Run the build (Python 3):

   ```sh
   python3 -m pip install -r scripts/fonts/requirements.txt
   python3 scripts/fonts/build.py            # every family
   python3 scripts/fonts/build.py "DM Sans"  # just one, for a quick look
   ```

3. Commit `families.json` and `src/lib/font-catalogue.json` from a full run.
   `npm test` checks the catalogue (`src/lib/font-catalogue.test.ts`).
4. After the release to `main`, run the **Fonts** workflow from the Actions
   tab, on `main`, with _Upload_ ticked. It builds again, fails if the committed catalogue doesn't
   match, and puts the files in the `levuche-fonts` R2 bucket.

Never edit `font-catalogue.json` by hand: its file names must match files
the build made.

## Cloudflare

The upload runs from `main`, with the environment `production`'s R2 key pair
([DEPLOY.md](DEPLOY.md#workflow-settings)) and `scripts/r2-items.mjs`. The
`levuche-fonts` bucket has to exist before the first upload, with the CORS
rule in `scripts/fonts/r2-cors.json` (any site may read, nothing may write),
because browsers only use a font from another site when it allows them. The
rule is set, once, by the owner:

```sh
npx wrangler r2 bucket cors set levuche-fonts --file scripts/fonts/r2-cors.json
```

Serving the bucket at `fonts.levuche.page` is #1137.

Fonts creators upload are kept in the same bucket under `u/` (app#1148,
`docs/DEPLOY.md`, "Uploaded fonts on fonts.levuche.page"). The workflow
only adds files, so it never touches them, and no catalogue family has the
id `u`.
