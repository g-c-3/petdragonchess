# Pet Dragon Chess (Android)

The Pet Dragon web game and engine ([g-c-3/pet-dragon](https://github.com/g-c-3/pet-dragon)) as an offline Android app.
A system WebView loads the game from the app's own assets; a small bridge adds file export, sharing and screen-on.

- Build: GitHub Actions (`build-android`), APK from the run's artifacts.
- Page and engine files: `python3 tools/sync_web.py --index <web/index.html> --pkg <dir>`.
- Licence: GPL-3.0, like the engine. Third-party notices for the engine are in `THIRD_PARTY_NOTICES.md` and `THIRD_PARTY_CRATES.md`, copied unchanged from the engine repository. The Nightwing chess engine (GPL-3.0-or-later, github.com/g-c-3/nightwing) has its notices in `THIRD_PARTY_NOTICES_NIGHTWING.md`.
- Emoji: Twemoji 14.0.2 by Twitter and contributors, bundled; code MIT, graphics CC-BY 4.0 (licence files in `app/src/main/assets/twemoji/`).
