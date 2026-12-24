# Sloboda: notes for Claude

A browser 3D strategy game on three.js for 2-4 players sharing one screen. Code, comments, documentation and commit messages are in English. The text players see in the game is in Ukrainian.

## Commands

- `npm run build` assembles `index.html` from `src/`. Run it after every change in `src/` and commit the result together with the change.
- `npm test` checks the rules, the balance and complete games between computer players. Run it after changing `src/rules.js`.
- Preview: `python3 -m http.server 8000`, or just open `index.html`.

`index.html` is generated, so never edit it by hand. There are no packages, bundler or minifier, and none should be added.

`main` is served by GitHub Pages at https://konstantinkonstantinovich.github.io/sloboda/, so every push to it goes live.

## Structure

Three files are joined into one page, in this order:

1. `src/rules.js`: a classic script exposing the global `Rules`. It touches neither the DOM nor three.js, so it also runs in Node.
2. `src/scene.js`: an ES module with the `World` class, the `Sound` object and shared data (`PLAYER`, `iconSVG`).
3. `src/ui.js`: the continuation of the same module, so it sees everything from `scene.js`. All of its code sits inside a `{ }` block.

### Rules (`rules.js`)

- The game state `G` is plain JSON, including the random generator (`G.rng`). Keep classes and functions out of it.
- The only way to change the state is `Rules.act(G, action)`. It returns a list of events and throws an error with a message for the player when the action is not allowed.
- Phases: `setupH`, `setupR`, `roll`, `discard`, `raid`, `steal`, `main`, `over`. `Rules.actor(G)` says who acts now: during `discard` that is not always `G.cur`.
- `Rules.topo(map)` returns the lands, crossings and borders of a map. The result is cached.
- `unfair()` defines the number balance: 0 means an even layout. Add any new constraint there and to the tests.
- `Rules.bot(G)` returns a single next action. The rules must not use any randomness outside `G.rng`.

### Turn flow (`ui.js`)

`dispatch(action)` → `Rules.act` → `show(event)` one by one with animations → `next()`. The state changes at once while the show is still running, so do not call `draw()` before the player should see the outcome (for example, before the dice stop). `epoch` interrupts the show when the game is closed.

Player names are typed by people: put them into HTML only through `esc()`.

### Scene (`scene.js`)

- Units: the hex side is `S = 4`, the water level is `y = 0`, flat land lies at about `0.5`.
- A building is a list of parts `{ k, c, g, p, r, t, d, m, s, off }`: surface kind, colour, geometry, position, rotation, start time, duration, motion, sound, removal time. Motions: `drop`, `post`, `rise`, `pop`, `plank`, `lay`. After the animation the parts merge into one mesh, which keeps frames cheap.
- All buildings share one material, `buildingMaterial()`. The `kind` attribute (the `KIND` table) selects the surface: add a new kind to both the table and the shader.
- Pass building geometry through `finish()` or the ready-made `box`, `cyl`, `cone`, `hip` and `limb`. Otherwise the attributes will not merge.
- Shadows update only while `this.dirty > 0`. When something moves, set `this.dirty = 2`.
- Animate with `this.anim(duration, fn)`, which respects `this.speed`. Do not use `setTimeout` for motion.

### Names used in the code

| Name | Meaning |
| --- | --- |
| `hutir` | homestead, worth 1 glory |
| `town` | stone town, worth 2 glory |
| `khata`, `komora` | the cottage and the log storehouse inside a homestead |
| `barrow` | the land without a number |
| `raider`, `raid` | the Pecheneg and the act of moving him |
| `guard` | the Guardsman card and the Defender of the Land award |
| `toloka`, `wagon`, `carol`, `bard` | the other cards |

## Rules that must not be broken

- **Old saves must open.** A change to the fields of `G` needs a migration in `Rules.upgrade()` and a test. Do not alter the shape of a map: add a new one and mark the old one `old: true`.
- The game is original: do not add names, logos, artwork or characters from other games.
- three.js is pinned to 0.170.0 in `build.sh`. Allowed script sources: cdn.jsdelivr.net, cdnjs.cloudflare.com, unpkg.com.
- The page also works inside a sandboxed frame: no `alert`, `confirm`, `window.open` or requests to other sites. Use `localStorage` only inside `try/catch`.
- Respect `prefers-reduced-motion`. Check the layout at 390, 720 and 1440 px wide.
- In-game Ukrainian text: numerals go through `plural()`, no emoji.
