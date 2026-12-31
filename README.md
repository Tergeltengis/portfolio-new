# tergeltengis.dev

Portfolio of Tergeltengis Bayarsaikhan. *Тэргэл* is the full moon and *тэнгис* is the sea, so the site is one night on the water: it opens at moonrise, passes the projects, each a 3D object afloat, and ends at dawn.

English at `/`, Mongolian at `/mn/`.

## Run it

Uses Node 26, set under `engines` in `package.json`, which Vercel reads too. Node 24 also works, with a warning from npm.

```sh
npm install
npm run dev               # http://localhost:4321
npm run build             # static site in dist/
npm run check             # types, including .astro files
npm run check:sculptures  # size, triangle and draw-call limits, fleet berths, 3D letters
```

`dist/` is plain static files, so any static host works. On Vercel, `vercel.json` sets the framework, build command and output folder, whatever the project settings say.

## How it is put together

| Part | Where |
| --- | --- |
| Project list, both languages | `src/content/projects.ts` |
| All other text | `src/content/copy.ts` |
| Page markup and styles | `src/components/Portfolio.astro`, `src/styles/global.css` |
| Scroll position to camera route | `src/scripts/main.ts`, `src/scene/journey.ts` |
| Renderer, lights, input | `src/scene/engine.ts` |
| Colours of the night, hour by hour | `src/scene/atmosphere.ts` |
| Sea: swell, wind ripples, mirror, moon glitter | `src/scene/ocean.ts`, `src/scene/waves.ts` |
| Glowing wake behind the pointer (compute shader) | `src/scene/plankton.ts` |
| Project objects | `src/scene/sculptures/<id>.ts` |

The scene uses Three.js `WebGPURenderer` with shaders written in TSL. Where WebGPU is missing it runs on WebGL 2, and where neither works the page is still complete, because all content is HTML. Add `?renderer=webgl` to the address to try the WebGL 2 path.

Phones take the GPU away from pages now and then. `src/scripts/stage.ts` then starts the scene again in a lighter version (`?renderer=light`), and leaves the plain page if that is lost too. iPhones run without glow and smoothed edges from the start. Add `?debug` to see on the page itself what the scene went through, for phones without developer tools.

Everything in the scene is generated in code. There are no model or texture downloads.

## Add a project

1. Add an entry to `src/content/projects.ts`. `berth: 'own'` gives it its own stop, `'fleet'` puts it under “Also built” and `'fun'` under “Just for fun”.
2. Create `src/scene/sculptures/<id>.ts` with a default export of type `SculptureFactory`. Use the shared materials in `src/scene/kit.ts`.
3. Run `npm run check:sculptures`.

Run that check after any change to the list or to a `berth`. The fleet has eight places in `formation` and the side projects two in `pair` (both in `src/scene/journey.ts`), and the check fails if either group outgrows them.

Old addresses such as `/projects` are redirected in `astro.config.ts`. The blog posts of the previous site are not part of this one, so their addresses show the 404 page.

## Fonts

Fira Sans Extra Condensed and Geologica, both under the SIL Open Font License. Both include the Mongolian letters Ө and Ү, which most condensed typefaces leave out. After changing `name.upper` in `src/content/copy.ts`, run `npm run build:letters` to make its 3D letters.

Licence texts are in `public/licenses.txt`.
