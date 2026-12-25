# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org).

## [1.3.0-beta.8] - 2026-12-25

### Added

- Even dice: all 36 possible throws are shuffled like a deck and each comes up once, so luck differs less between the players. The kind of dice is chosen before the game; ordinary dice stay available. The log shows which kind is in use.

### Changed

- New games use even dice unless the other kind is chosen. Games already started keep the ordinary ones.

## [1.3.0-beta.7] - 2026-12-25

### Added

- Big party, a separate mode for five or six players in all three ways to play. It has a land of its own, the Wide Steppe: 30 lands, two barrows, 28 numbers, 11 fairs and 33 cards.
- Building between the turns in a big party: after every turn the others may build and buy cards one after another, without trade, the storehouse or playing cards. The game asks only those who can afford something, and the questions can be switched off until one's own turn.
- Two more player colours, pink and turquoise, chosen to differ from the others for colour-blind players too.

### Changed

- A room for a big party has six seats, and the room list shows how many seats there are.

## [1.3.0-beta.6] - 2026-12-25

### Added

- Full screen on phones and tablets: a button in the main menu and next to the game menu. Safari on iPhone does not allow it for pages, so there the button explains how to add the game to the home screen, where it opens without the browser. The game has its own icon for that.
- Picture quality in the game menu: automatic, sharpest or light, with the current state shown.

### Changed

- The picture uses the full density of the screen, up to three pixels per point instead of two. Number stones are drawn twice as sharp.
- A phone lying on its side gets a low panel in one row, so the whole land is visible.

### Fixed

- The picture on phones became blurred and stayed so: one stutter, or the 30 frames a second of the battery saving mode, was enough to lower the resolution for good. Now slow devices give up grass and shadows before sharpness, battery saving is recognised, and the quality comes back.

## [1.3.0-beta.5] - 2026-12-25

### Changed

- The raider is now a band of three detailed Pecheneg riders: a leader in plate armour with a banner, an archer and a torchbearer. They stand behind the number instead of on it, and ride round to the far side when the player turns the land.
- The occupied land is scorched: the ground and crops darken, plants under the hooves are trampled, hives are tipped over. Everything recovers when the band leaves.
- On the way to another land the band rides round towns, windmills and number stones.

## [1.3.0-beta.4] - 2026-12-25

### Changed

- Construction is animated anew. A homestead rises brick by brick, gets its whitewash, rafters and a thatched roof laid tier by tier, then a palisade stake by stake. A town is built course by course around the whole wall, with blocks, scaffolding and shingled roofs. A homestead that becomes a town is first taken down from the top.
- The camera comes closer to a construction site.
- Construction is never hurried or skipped in a network game when several moves arrive at once.
- A construction site is drawn in one pass instead of hundreds, which halves the drawing work on phones.

### Fixed

- Parts of buildings kept turning while they fell, so roofs flew upside down and the finished house appeared out of nowhere.

## [1.3.0-beta.3] - 2026-12-25

### Added

- Turn timer for network games: none, 60, 90 or 120 seconds, chosen before the room is created and changeable in the lobby. Everyone sees the countdown. When it ends, the game does only what the rules demand and passes the turn, so a missing player no longer stops the others.
- Any player may offer a trade to the one whose turn it is, once per turn.
- The page reloads itself when the server has been updated.

### Changed

- Trade offers appear as cards next to the board instead of a window over it, and several can be open at once.
- An offer expires after 30 seconds, and the active player can make three per turn. With the timer on, every offer adds 15 seconds to the turn, 45 at most.
- The cost of a building has one icon per unit: in colour for what the player has, grey for what is missing.

## [1.3.0-beta.2] - 2026-12-25

### Changed

- A land freed from the raider no longer gives an extra resource: a homestead always yields 1, a town 2.
- On a seven only the player who rolled gives up half of their resources.
- The cost of a building shows what is missing: filled green for enough, outlined red for lacking, with a count such as 1/2.
- Larger icons, and buttons that stay readable while unavailable. On phones the building buttons take two rows.
- Labels and buttons can no longer be selected; room addresses, codes, the log and the rules can.

### Fixed

- An invitation to a new room no longer returns the player to an earlier unfinished game. The address of the page names the room, and the menu offers the way back to the old one.
- Resource names in the log take the right case.

## [1.3.0-beta.1] - 2026-12-25

### Added

- Deployment on any port with `HTTP_PORT`, for servers where 80 and 443 are taken, and instructions for running behind an existing proxy.
- `PRIVATE_ROOMS` in the Compose file.

## [1.2.0] - 2026-12-25

### Added

- Docker image, a Compose file for one container, and a Docker Swarm stack with automatic HTTPS.
- Rooms are saved to disk (`DATA_DIR`), so games survive restarts and updates of the server.
- Private rooms (`PRIVATE_ROOMS`): joining only by link or by a six-letter code.
- Request limits per address, a health check and a graceful shutdown.

## [1.1.0] - 2026-12-24

### Added

- Game mode picker: against the computer, on one screen, or over a local network.
- LAN server (`npm start`) with rooms, a QR code for joining, trade offers between devices, reconnecting, and the computer standing in for a missing player.
- "Коло" map: a regular hexagon of 19 lands, now the default.
- The version number in the main menu and the game menu.
- Server tests that play complete games over HTTP.

### Changed

- The rules reject malformed actions before changing anything.

## [1.0.0] - 2026-12-24

### Added

- First release: 2-4 players on one screen with optional computer opponents, three maps, animated construction, trading, cards, a mounted raider and autosave.

[1.3.0-beta.2]: https://github.com/konstantinkonstantinovich/sloboda/compare/main...develop
[1.3.0-beta.1]: https://github.com/konstantinkonstantinovich/sloboda/commit/a02a5c8
[1.2.0]: https://github.com/konstantinkonstantinovich/sloboda/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/konstantinkonstantinovich/sloboda/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/konstantinkonstantinovich/sloboda/releases/tag/v1.0.0
