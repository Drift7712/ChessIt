# ChessIt

Chess website and app: 35 bots (100 to 3500 ELO), 6 coaches with 279 lessons on gambits, attacks and defences, online games, private matches with a code, a board editor, 60 board styles, 61 piece styles, and two tournaments a day.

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
| `DRIFT_EMAIL` | Email of the Drift account. Only used when emails are confirmed (see below). |
| `SITE_URL` | Address of the site on Netlify, for confirming emails. |
| `DRIFT_PASSWORD` | Password of the Drift account. Change it here and restart; old logins stop working. |
| `TOURNAMENT_HOURS`, `TOURNAMENT_TZ` | Start hours of the two daily tournaments, and the time zone. |
| `CHEATS_IN_TOURNAMENTS` | `false` switches Drift's cheat menu off in tournament games. |
| `TRUST_PROXY` | Set to `true` when a hosting company's proxy sits in front of the server. |
| `DB_FILE` | Where accounts are stored. Default `data/chessit.db`. |

`.env` holds a password: never upload it to GitHub.

## Put it on the internet

### Netlify

The website is served from `public/`, the game server is `netlify/server/index.mjs` (Netlify Server) and accounts are in Netlify Database. Set `DRIFT_PASSWORD` under Project configuration > Environment variables, then deploy again after every change to it.

On the free plan one small server runs. It stops after 5 quiet minutes and starts again when somebody opens the site. Accounts stay safe, but a new version ends games that are being played.

### Any other host

Any host that runs Docker or Node, keeps **one** server running and offers a **permanent disk** works. Use the `Dockerfile`, mount the disk at `/data`, and enter the settings above in the host's own settings page. Without a permanent disk all accounts are lost at each restart. The site needs HTTPS (hosts provide it).

## iPhone and Android

**Without an app store:** open the site on the phone, then Share > Add to Home Screen (iPhone) or menu > Install app (Android).

**As store apps:** the projects are in `ios/` and `android/`. Put your server's address in `public/js/config.js`, then run `npm run app:sync`.
- Android: open `android/` in Android Studio and build. Google Play needs a developer account.
- iPhone: open `ios/App/App.xcodeproj` in Xcode on a Mac. The App Store needs an Apple developer account.

Empty `public/js/config.js` again before you deploy the website, or keep the full address there for both.

## Confirmed emails

On Netlify, players must confirm an email address before they can play. Netlify Identity sends the email. Switch it on once: Netlify dashboard > the project > Identity > Enable Identity, and leave "autoconfirm" off. The server notices this within a minute. While Identity is off, or on your own computer, no email is asked.

## Moving from another ChessIt site

Set `OLD_SITE` to the address of the old site. Players then log in with their old name and password, and their account is copied from there (`server/move.js`). Names of the old site cannot be taken by others while the old site is online.

## Logging in

With confirmed emails on, the password alone is not enough: Netlify Identity sends a link, and the login goes on when it is opened in the same browser, or on another device with the code from the login screen. A browser is remembered for 30 days. Netlify sends at most one such email every 15 minutes to an address. `LOGIN_EMAILS=false` switches this off.

## Closing online play

To show "Coming soon" at online games, private matches and tournaments, change `window.CHESSIT_ONLINE` to `false` in `public/js/config.js`.

## Rules worth knowing

- New players start at 500 ELO. Bot, online, tournament and private games count for ELO and streak. Games on editor boards do not.
- Games against Drift count for both players, also when a power is used. Drift has three switches in the cheat menu to protect the opponent, Drift or both. They stay on until they are switched off, and do nothing while the cheats are off.
- Restarting the server ends games in progress without a result.

## Rating moves

`public/js/review.js` rates moves (brilliant, best, mistake...). Stockfish runs in the player's browser from `public/engine/` (GPL-3.0). Your own moves get a sign at once, in every kind of game. The other player's moves are rated when the game is over, because a sign during the game would be a hint.

## Puzzle of the day

`server/puzzles.js` holds one puzzle for each day, from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). After the last one it starts again.

## Lessons

`tools/lessons.txt` lists every lesson: name, side, player and idea. After a change, download `a.tsv` to `e.tsv` from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0) and run `node tools/build-lessons.mjs <that folder>`. It stops if a name or move is wrong.

## Lessons with real players

Anybody can offer to be a coach (Learn > Learn with a real player). Both see one live board; the coach decides whether the student may move. Because players can be children, people who do not know each other type in a safe chat: only words of a fixed list and chess moves go through (`server/safechat.js`). Free typing, microphone and screen sharing (`public/js/talk.js`, WebRTC) work only in lessons joined with a secret code. Lessons are free; there are no payments. The voice (`public/js/voice.js`) goes through the game server as small pieces of sound that are never stored, so it works on every network. The screen goes straight between the browsers; without a TURN server that does not work on some strict networks.

## ChatGPT

Players can play OpenAI's real model (`server/chatgpt.js`). On Netlify it runs through the AI Gateway in `netlify/functions/gpt.mjs`, paid with the credits of the site; elsewhere set `OPENAI_API_KEY`. `OPENAI_MODEL`, `GPT_GAMES_PER_PLAYER` and `GPT_GAMES_PER_DAY` are optional; without them there is no limit. A player can allow ChatGPT to cheat: then it sometimes invents a move against the rules. These games do not change ELO. If the model does not answer, the game is called off; another engine never plays in its name.

## Special pieces

The editor has four: amazon (`A`, queen and knight), kangaroo (`G`, hops over the first piece in any queen direction and lands right behind it), rabbit (`H`, kangaroo and knight) and camel (`C`, an amazon that jumps over every piece). Stockfish does not know them, so our own engine plays those boards.

## Clubs

Everybody can start one club or be in one. Clubs have a tag, a leader and an average ELO, and are sorted by members. Moderators can close a club.

## Recording

`public/js/recorder.js` records the board, the page, a part the player draws, a window or the whole screen. It happens in the browser and the video goes to the downloads. Phones cannot do this in a web page.

## Teachers

`/teachers` lists everybody who teaches: a text about them, when they have time, posts, stars and a chat. Only somebody who had a lesson of at least a minute can give stars. The chat outside lessons uses the safe chat; only a student can start it and both can stop it. Three reports hide a page until a moderator looks.

## Made by players

Players post their own gambits and tricks (Learn > Made by players). Links, contact details and bad words are refused, three reports hide a post until a moderator looks at it, and Drift and moderators can remove posts.

## Moderators

Only Drift, who has the title OWNER, can make somebody a moderator or undo it: by typing a name, in the profile or with a cheat. Moderators have the title MOD and can kick, ban or remove the picture of the player they are playing, but not of Drift or of another moderator. They have the cheat menu too, without "Make moderator" and "Remove moderator". Against Drift only Drift has the menu; two moderators against each other play a normal game. Drift and moderators can hide their title in their profile.

## Code

`server/core.js` game rules, matches, tournaments · `server/cheats.js` Drift's menu (never sent to other players) · `server/engines.js` bots · `public/js/chess.js` chess rules · `public/js/boards.js`, `pieces.js`, `fx.js` styles.

`npm test` runs the tests. `node test/ladder.mjs` plays bots against each other to check their strength.

The classic pieces are by Cburnett and Rfc1394 (Wikimedia Commons), CC BY-SA 3.0.

Bots from 1400 up use Stockfish, which can only aim at a rating up to 3190; the 3200 to 3500 bots play at full strength with more and more thinking time. It is GPL-3.0, in `vendor/stockfish`, and runs as a separate program.
