# Sloboda: notes for Claude

A browser 3D strategy game on three.js for 2-4 players, or 5-6 in a big party: against the computer, on one screen, or over a local network. Code, comments, documentation and commit messages are in English. The text players see in the game is in Ukrainian.

## Commands

- `npm run build` assembles `index.html` from `src/`. Run it after every change in `src/` and commit the result together with the change.
- `npm test` checks the rules, the balance, complete games between computer players and the LAN server. Run it after changing `src/rules.js` or `server/`.
- `docker compose up --build` runs the server in a container; `SITE=<domain> ./deploy/deploy.sh` or `HTTP_PORT=<port> ./deploy/deploy.sh` deploys the Swarm stack. See `docs/DEPLOY.md`.
- `npm start` runs the LAN server on port 8000. It is also the way to preview; opening `index.html` directly works too, but without network play.

`index.html` is generated, so never edit it by hand. There are no packages, bundler or minifier, and none should be added.

## Branches and versions

- Work goes to `develop`. `main` holds releases only: GitHub Pages serves it at https://konstantinkonstantinovich.github.io/sloboda/, so every push to it goes live.
- The version lives in `package.json`; `build.sh` puts it into the page. On `develop` it carries a pre-release suffix: `1.1.0-beta.1`.
- Raise it with `npm version <version> --no-git-tag-version`, which also rebuilds `index.html`. Patch: fixes. Minor: new features. Major: saves or the network protocol stop being compatible.
- Describe every visible change in `CHANGELOG.md`.
- To release: drop the suffix, date the changelog entry, merge `develop` into `main`, tag the commit `v<version>`. Release only when asked to.

## Structure

Six files are joined into one page, in this order:

1. `src/rules.js`: a classic script exposing the global `Rules`. It touches neither the DOM nor three.js, so it also runs in Node.
2. `src/quality.js`: a classic script exposing the global `Quality`, which picks the resolution and the detail for the device. It knows nothing about graphics either.
3. `src/scene.js`: an ES module with the `World` class, the `Sound` object and shared data (`PLAYER`, `iconSVG`).
4. `src/raider.js`: the sculpting helpers and the `Band` class, the three Pecheneg riders. Same module.
5. `src/net.js`: the `Link` class, the browser side of network play. Same module.
6. `src/ui.js`: the end of the same module, so it sees everything above. All of its code sits inside a `{ }` block.

### Rules (`rules.js`)

- The game state `G` is plain JSON, including the random generator (`G.rng`). Keep classes and functions out of it.
- The only way to change the state is `Rules.act(G, action)`. It returns a list of events and throws an error with a message for the player when the action is not allowed.
- Phases: `setupH`, `setupR`, `roll`, `discard`, `raid`, `steal`, `main`, `extra`, `over`. `Rules.actor(G)` says who acts now. On a seven only the one who rolled discards, but `G.need` still holds a number per player, and saves from before 1.3 may ask several.
- `Rules.topo(map)` returns the lands, crossings and borders of a map. The result is cached.
- A map with `big: true` is a big party: `Rules.party(map)` gives the fewest and most players, the deck gets `more` cards, and `G` has `line` and `whose`. After `end` the phase is `extra`: `G.cur` is the player who may build now, `G.line` those who come after, `G.whose` the one whose turn has ended. `G.turn` grows only when the line is empty. Those who cannot afford anything are skipped, and so are computers without plans. Normal games have neither field and must play move for move as before.
- `toss()` throws the dice. An even game has `G.bag`, the rest of a shuffled deck of 36 throws; without the field the dice are independent, which is how old saves go on. The bag is a secret like `G.rng`, so `Rules.view` empties it. The dice must never depend on who throws them: a test compares the odds of every player.
- `unfair()` defines the number balance: 0 means an even layout. Add any new constraint there and to the tests.
- `Rules.bot(G)` returns a single next action. The rules must not use any randomness outside `G.rng`.

### Turn flow (`ui.js`)

`dispatch(action)` → `Rules.act` → `show(event)` one by one with animations → `next()`. The state changes at once while the show is still running, so do not call `draw()` before the player should see the outcome (for example, before the dice stop). `epoch` interrupts the show when the game is closed.

Building between the turns (`extra`) has three faces: with several people on one screen `builders()` asks the whole table once instead of a curtain for each; a single person and network players get a hint with a button that adds them to `hush` until their own turn. `G.cur` is then not the owner of the turn, so do not use it as such.

In a network game `net` is set: `dispatch` sends the action to the server, `heard` receives messages, and `pump` plays the received moves one after another. The client never runs `Rules.act` there and never moves for the computer.

Player names are typed by people: put them into HTML only through `esc()`.

### Game server (`server/`)

- `room.cjs` owns the real state; `index.cjs` is plain HTTP with server-sent events; `store.cjs` keeps rooms on disk. No dependencies.
- Offers and the turn clock ("the table" in `room.cjs`) belong to the server only; `rules.js` knows nothing about time. Clients get them in every `game`, `act` and `table` message as time left, never as a date, because clocks of devices differ. A clock stands still while moves are being shown (`SHOW` times) and while nobody is connected.
- A room has as many seats as its map allows. Switching to a smaller map is refused while the extra seats are taken.
- Building between the turns has a clock of its own, `BETWEEN` seconds for each player, and only if the room has a turn timer.
- When the time is up, `timeUp()` rolls, discards, raids or settles through `Rules.bot` and ends the turn. It must never build or buy.
- What must survive a restart goes into `Room.toJSON()` and `Room.from()`. Call `this.changed()` after every change of a room.
- Exactly one process may own the rooms: keep `replicas: 1` and `order: stop-first` in `deploy/stack.yml`.
- `SIGTERM` saves every room and closes the connections; the browsers reconnect by themselves.
- Clients get `Rules.view(G, player)` and `Rules.eventFor(event, player)`: random state, deck order and other hands never leave the server. A new secret in `G` or in an event must be hidden there and covered by a test.
- `G.look` seeds the scenery. The real `G.seed` stays on the server because it would reveal the dice.
- Everything from the network is untrusted: `Rules.act` must reject malformed values before changing the state.
- A `Fail` carries a message for the player; any other error is a bug and is logged.
- The computer waits for `showTime(events)`, so update `SHOW` and `SHOW_BUILD` when animations get longer or shorter.

### Scene (`scene.js`)

- Units: the hex side is `S = 4`, the water level is `y = 0`, flat land lies at about `0.5`.
- A building is a list of parts for `mergeParts()`: `k` surface kind, `c` colour, `g` geometry (or `b`, the size of a plain block), `p` place, `r` turn, `t` start time, `d` duration, `m` motion, `s` sound, `f` a puff of dust, `off` removal time. Motions: none (lowered into place by `l`), `pop` (swells), `draw` (drawn out along `a`, upwards by default). Parts never turn while they move.
- `tmp` parts are seen only during construction (bricks, blocks, scaffolding), `fin` parts only in the finished house (the solid walls behind them). `lay()` and `layRound()` cut a wall into blocks along the joints of the `ashlar` shader, so the swap at the end cannot be seen. Keep `ROW` and `COL` there equal to the numbers in the shader.
- A construction site is one mesh and one draw call: the motion is computed in the vertex shader (`PLACE`) from the attributes `ba`, `bp`, `bx` and the time `uB`. Do not animate parts as separate objects, phones cannot keep up.
- All finished buildings share one material, `buildingMaterial()`; a site under construction gets its own copy with the `BUILD` define. The `kind` attribute (the `KIND` table) selects the surface: add a new kind to both the table and the shader.
- Pass building geometry through `finish()` or the ready-made `box`, `cyl`, `cone`, `hip` and `limb`. Otherwise the attributes will not merge.
- Shadows update only while `this.dirty > 0`. When something moves, set `this.dirty = 2`.
- Animate with `this.anim(duration, fn)`, which respects `this.speed`. Do not use `setTimeout` for motion.

### Picture quality (`quality.js`)

- The loop calls `look.step(dt)` for every frame; `World.setQuality({ px, detail })` applies a level. When `step` returns false, nothing is drawn for that frame: the display itself is being timed, because battery saving on phones gives 30 frames a second however little there is to draw.
- Sharpness goes last. Never lower the resolution for a device that keeps about 30 frames a second, and never without a way back. Change the rules together with the imaginary devices in `test/quality.test.cjs`.
- Plants that may be thinned out go through `inst()` with `flat` below 0.17; they are stored in random order for that.

### Web app (`app/`)

The manifest and the icons let a phone put the game on its home screen. The server serves only the files listed in `APP`. Safari on iPhone has no full screen for pages, so `full()` shows instructions there. Everything on the screen edge must respect `env(safe-area-inset-*)`.

### The band (`raider.js`)

- The three riders are one skinned mesh: every part belongs to one bone, so the whole band is a single draw call. Move bones, never add separate meshes.
- Keep the band under 60 thousand triangles. Hair and fur are `lock()` (9 triangles), armour is `plate()`, rivets are `bead()`; `sweep()` is for smooth bodies.
- The riders stand on a ring behind the number (`POSTS`) so that it stays readable, and `circle()` takes them round when the player turns the land. `choose()` keeps them away from `solids`.
- `World.trample()` and `World.scorch()` change the plants of the occupied land and must restore them exactly. Register new scenery with `solid()`, or pass `flat` to `inst()` for plants.
- No player colour (`PLAYER` in `scene.js`, six of them) on the riders: their green and ochre are in `RAID`.

### Names used in the code

| Name | Meaning |
| --- | --- |
| `hutir` | homestead, worth 1 glory |
| `town` | stone town, worth 2 glory |
| `khata`, `komora` | the cottage and the log storehouse inside a homestead |
| `barrow` | the land without a number |
| `raider`, `raid` | the band of Pechenegs and the act of moving it |
| `guard` | the Guardsman card and the Defender of the Land award |
| `toloka`, `wagon`, `carol`, `bard` | the other cards |

## Rules that must not be broken

- **Old saves must open.** A change to the fields of `G` needs a migration in `Rules.upgrade()` and a test. Do not alter the shape of a map: add a new one and mark the old one `old: true`.
- The game is original: do not add names, logos, artwork or characters from other games.
- three.js is pinned to 0.170.0 in `build.sh`. Allowed script sources: cdn.jsdelivr.net, cdnjs.cloudflare.com, unpkg.com. The QR code library is pinned to qrcode-generator 1.4.4 in `ui.js` and is optional.
- The page also works inside a sandboxed frame: no `alert`, `confirm`, `window.open` or requests to other sites. Requests to the LAN server happen only when `Link.here` is true. Use `localStorage` only inside `try/catch`.
- Respect `prefers-reduced-motion`. Check the layout at 390, 720 and 1440 px wide, and at 844 x 390 for a phone on its side.
- In-game Ukrainian text: numerals go through `plural()`, no emoji.
