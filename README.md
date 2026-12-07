# Fathom Circuit

Fathom Circuit is a neon falling-block arcade game. Stack pieces, clear rows, and alternate clear sizes to earn Relay bonuses. Play in the illuminated Cabinet or switch to Focus for a quieter game.

![Fathom Circuit in Cabinet view during a Classic run](docs/screenshots/cabinet-gameplay.jpg)

## Run locally

Use Node.js 22.18+ or a newer supported Node.js LTS release.

```sh
npm ci
npm run dev
```

Vite prints the local URL. The game runs in the browser with Canvas 2D and Web Audio. Settings and records stay in browser storage on the game’s origin.

## Modes

| Mode    | Goal                                                                                                         | Starting gravity |
| ------- | ------------------------------------------------------------------------------------------------------------ | ---------------- |
| Classic | Chase a high score until the stack blocks a new piece. Speed increases every eight lines.                    | 850 ms per row   |
| Sprint  | Clear 30 lines for your fastest time.                                                                        | 750 ms per row   |
| Ultra   | Score as many points as possible in 2:30. Speed increases every eight lines. An overflow ends the run early. | 800 ms per row   |
| Zen     | Play at a steady speed with no time limit. A blocked spawn ends the run.                                     | 1,250 ms per row |

Classic and Ultra gravity multiply by 0.84 each level down to 65 ms per row. The clock measures active play. Losing window focus or opening a dialog during play pauses the run. Resume explicitly to continue. Restart and mode changes discard the current run. Records are written when a run reaches its goal or overflows.

## Controls

| Action                  | Keyboard | Standard-mapped gamepad       |
| ----------------------- | -------- | ----------------------------- |
| Move horizontally       | ← / →    | D-pad or left stick           |
| Soft drop               | ↓        | D-pad down or left stick down |
| Hard drop               | Space    | D-pad up                      |
| Rotate clockwise        | ↑ or X   | Bottom face button            |
| Rotate counterclockwise | Z        | Right face button             |
| Hold or exchange        | C        | Left bumper                   |
| Pause or resume         | Esc      | Start                         |

Use the marked arcade buttons on touch devices in portrait or landscape. Settings supports physical keyboard remapping and presets for initial repeat delay, horizontal repeat, and soft-drop repeat. The defaults are 155, 45, and 35 ms. The most recently pressed horizontal direction takes precedence until released. X remains an alternate clockwise key while ↑ is assigned to that action and X has no other explicit assignment. Start play with the onscreen Play button, which also gives the browser a user gesture for audio.

## Pieces, rotation, and locking

- The playfield contains 12 columns and 22 visible rows. The seven four-cell shapes are shuffled once per bag. Three upcoming pieces are shown during play.
- The silhouette marks the hard-drop landing. A resting piece locks after 475 ms of ground contact. The first eight successful moves or rotations made while grounded reset that delay. Airborne time does not count toward it. Hard drop locks immediately.
- Hold can replace each active piece once. An empty hold consumes the next queued piece. Swapping with a held piece preserves the queue. The replacement enters at its normal spawn orientation.
- Pieces rotate 90° in a fixed square matrix. The square keeps its appearance and position. Clockwise rotation tries offsets in this order, with positive x rightward and positive y downward.

```text
(0, 0), (-1, 0), (1, 0), (-2, 0), (2, 0),
(0, -1), (-1, -1), (1, -1), (0, -2)
```

Counterclockwise rotation mirrors the horizontal offsets. A rotation commits only if all resulting cells are inside the board and clear of the stack. All completed rows are cleared together on lock. A blocked spawn ends the run, including a spawn triggered by hold.

## Scoring

| Action                                | Points                                                      |
| ------------------------------------- | ----------------------------------------------------------- |
| Soft drop                             | 1 per cell                                                  |
| Hard drop                             | 2 per cell                                                  |
| Single / double / triple / four lines | 120 / 350 / 650 / 1,100                                     |
| Combo                                 | 40 for each preceding consecutive clear                     |
| Back-to-back                          | 550 for a four-line clear following another four-line clear |
| Relay                                 | 150 for consecutive clears of different sizes               |

The clear and its bonuses use the level at the time of lock. A lock clearing zero rows resets the combo and Relay chain. A clear of one to three lines breaks the back-to-back chain. Zero-line placements preserve that chain. Rotation maneuvers do not award separate points.

Per-mode statistics include high score, most lines, best combo, runs, pieces, time played, four-line clears and Relays. Sprint also records the quickest successful finish. Settings, bindings, timing presets and records use the `fathom-circuit:v1` local storage key. Invalid fields fall back to safe defaults. A browser with blocked storage can still play. Active runs end when the page closes or reloads.

## Architecture

| Location          | Responsibility                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `src/game/`       | Seeded seven-bag, board and collision, piece geometry, mode rules, scoring, and a DOM-free engine |
| `src/platform/`   | Shared input repeat, standard gamepads, Web Audio synthesis, and versioned save validation        |
| `src/renderer.ts` | Canvas board and previews, cached grid, ghost, attract display, and clear effects                 |
| `src/main.ts`     | One requestAnimationFrame loop, native dialogs, event handling, and HUD                           |
| `tests/`          | Unit and deterministic route tests, browser interaction, and profiling                            |

Vite and strict TypeScript support the existing single-page project. Native HTML, CSS, and Canvas handle the interface and rendering with zero bundled third-party runtime code. The engine can reproduce a run from its seed and timed action sequence. The test harness uses this to exercise complete runs.

## Verification

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npx playwright install chromium webkit
npm run test:browser
npm run build
```

The browser suite covers desktop keyboard play, touch in Chromium and WebKit, portrait and short landscape, rapid inputs, both timed modes, settings, and automated accessibility checks. Browser gamepad verification uses a simulated standard controller. `npm run capture` captures the live game and renders the share image. `npm run profile` runs a three-minute instrumented Zen session. These two commands expect a server at `http://127.0.0.1:48173/` or the URL in `ARCADE_URL`.

## Artwork and audio

The circuit mark, favicon and social preview are project-specific. The arcade environment was generated for this project with built-in ImageGen. The game synthesizes its original score and effects with Web Audio. Music starts muted and can be enabled in Settings. Space Grotesk is self-hosted under SIL Open Font License 1.1. [Local license](public/brand/OFL-Space-Grotesk.txt)

The original checkout used Circus by Dan Roseman and Budmo Jiggler by Ray Larabie. Its tracked files included no corresponding license text. The old lightning photo includes Dreamstime attribution in its metadata, and the other cabinet, background, joystick, and game imagery lacked documented distribution permissions in the checkout. The new build excludes these files. The repository has no project-level license on record. See the [delivery report](docs/DELIVERY.md) for asset provenance and commercial review status.

## Static hosting and AllMighties

Run `npm run build` and serve `dist/` over HTTPS. `npm run preview` serves the production output locally. The checked-in Vercel configuration uses the Vite preset, `npm ci`, and the `dist` output. All required gameplay files are bundled and site routes use relative asset paths. Before public launch, put the approved canonical URL and an absolute share-image URL in the metadata. [Vercel’s Vite documentation](https://vercel.com/docs/frameworks/frontend/vite)

For Git-connected Netlify sites, `netlify.toml` sets Node.js 22, runs `npm run build`, and publishes `dist`. For a manual Netlify upload, build locally and upload the `dist` folder. The generated `dist/index.html` loads the bundled JavaScript and CSS, with artwork available under `dist/brand/`. [Netlify’s Vite documentation](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/)

An eventual AllMighties product listing can launch the approved static origin and use the checked-in brand image and screenshots. The [delivery report](docs/DELIVERY.md) lists the catalog fields and asset paths.
