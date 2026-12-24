# Dala Loom

The company website, built with [Astro](https://astro.build) as static HTML. three.js draws the two 3D scenes and GSAP drives the scroll effects.

## Routes

- `/`: company overview
- `/apps/`: product directory
- `/apps/qrda/`: QRda product page
- `/apps/qrda/privacy/`: QRda privacy policy, in Russian only. The mobile app and the backend consent text link to this URL, so it must not move.

The first three are in English at these addresses, in Russian under `/ru/` and in Kazakh under `/kk/`.

## Copy

All text outside the privacy policy is in `src/i18n/copy.json`, one block per language with the same keys. To change or add text, edit all three blocks; `npm run check` fails if `ru` or `kk` misses a key that `en` has.

## Local development

Needs Node 22.23.4 or newer.

```sh
npm install
npm run dev       # http://127.0.0.1:4321
npm run check     # type check
npm run build     # static output in dist/
npm run preview   # serve dist/
```

## Privacy policy text

The legal text is in `src/content/qrda-privacy.ru.html`. Edit it there. The page
`src/pages/apps/qrda/privacy.astro` renders it unchanged, adds `id` attributes to the numbered
headings and builds the contents list from them. The version and effective date line is in the
page file, so update it together with the text. The page's only script points the header and footer links back to the
language the visitor was reading.

## Layout

- `src/pages/`: one file per route, with `[...lang]` building each language
- `src/components/`: header, footer, weave swatches and the QR placard
- `src/scripts/`: the script for each interactive page
- `src/scene/`: the shared 3D stage (`stage.ts`), the motion preference (`motion.ts`) and the scenes
- `public/posters/`: still images shown where the steppe scene cannot run

## Cloudflare Workers

The site is the Cloudflare Worker `dala-loom`, deployed by Workers Builds from
`dalaloomstudios/dala-loom`. It serves static files only: `wrangler.jsonc` points it at `dist/`,
with no Worker script and no Astro adapter. Keep that file, because without it `wrangler deploy`
configures the project itself.

Required values under the Worker's **Settings > Build**:

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Root directory: `/`
- Production branch: `main`

Node comes from `.node-version`.
