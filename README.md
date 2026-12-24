# ChessIt

Chess website and app: 25 bots (100 to 2500 ELO), online games, private matches with a code, a board editor, 60 board styles, 61 piece styles, and two tournaments a day.

## Start it on a computer

Needs [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm install
```

```bash
npm start
```

Open http://localhost:3000. Phones on the same wifi can open `http://<your computer's address>:3000`.

## Settings (`.env`)

| Setting | What it does |
| --- | --- |
| `DRIFT_PASSWORD` | Password of the Drift account. Change it here and restart; old logins stop working. |
| `TOURNAMENT_HOURS`, `TOURNAMENT_TZ` | Start hours of the two daily tournaments, and the time zone. |
| `CHEATS_IN_TOURNAMENTS` | `false` switches Drift's cheat menu off in tournament games. |
| `TRUST_PROXY` | Set to `true` when a hosting company's proxy sits in front of the server. |
| `DB_FILE` | Where accounts are stored. Default `data/chessit.db`. |

`.env` holds a password: never upload it to GitHub.

## Put it on the internet

GitHub alone cannot run ChessIt: GitHub Pages only shows fixed pages, and ChessIt needs a server for accounts, online games and tournaments. GitHub stores the code; a hosting company runs it.

With Render: choose New > Blueprint on render.com, pick this GitHub repository, and type Drift's password when it asks for `DRIFT_PASSWORD`. The settings are in `render.yaml`. That plan costs money each month because it includes a permanent disk.

### Any other host

Any host that runs Docker or Node, keeps **one** server running and offers a **permanent disk** works. Use the `Dockerfile`, mount the disk at `/data`, and enter the settings above in the host's own settings page. Without a permanent disk all accounts are lost at each restart. The site needs HTTPS (hosts provide it).

## iPhone and Android

**Without an app store:** open the site on the phone, then Share > Add to Home Screen (iPhone) or menu > Install app (Android).

**As store apps:** the projects are in `ios/` and `android/`. Put your server's address in `public/js/config.js`, then run `npm run app:sync`.
- Android: open `android/` in Android Studio and build. Google Play needs a developer account.
- iPhone: open `ios/App/App.xcodeproj` in Xcode on a Mac. The App Store needs an Apple developer account.

Empty `public/js/config.js` again before you deploy the website, or keep the full address there for both.

## Opening online play

Online games, private matches and tournaments show "Coming soon". To open them, change `window.CHESSIT_ONLINE` to `true` in `public/js/config.js`.

## Rules worth knowing

- New players start at 500 ELO. Bot, online, tournament and private games count for ELO and streak. Games on editor boards do not.
- Drift's opponents never win or lose ELO, streak or record; only Drift's numbers change.
- Restarting the server ends games in progress without a result.

## Code

`server/core.js` game rules, matches, tournaments · `server/cheats.js` Drift's menu (never sent to other players) · `server/engines.js` bots · `public/js/chess.js` chess rules · `public/js/boards.js`, `pieces.js`, `fx.js` styles.

`npm test` runs the tests. `node test/ladder.mjs` plays bots against each other to check their strength.

The classic pieces are by Cburnett and Rfc1394 (Wikimedia Commons), CC BY-SA 3.0.

Bots from 1400 up use Stockfish (GPL-3.0, in `vendor/stockfish`), run as a separate program.
