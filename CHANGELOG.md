# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org).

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

[1.3.0-beta.1]: https://github.com/konstantinkonstantinovich/sloboda/compare/main...develop
[1.2.0]: https://github.com/konstantinkonstantinovich/sloboda/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/konstantinkonstantinovich/sloboda/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/konstantinkonstantinovich/sloboda/releases/tag/v1.0.0
