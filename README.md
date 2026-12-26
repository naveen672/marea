# Marea

An open-world driving game set in a made-up coastal city, built with three.js and WebGL 2. The code was written by Claude Opus 5.6 from short prompts.

**Play it in your browser: https://naveen672.github.io/marea/** (best on a computer, in Chrome)

![Four scenes from Marea](docs/cover.jpg)

## Play on your own computer

Download or clone this repository, open a terminal in its folder and run `python3 -m http.server 8321`. Then open http://127.0.0.1:8321. Opening `index.html` directly will not work.

On a Mac with Apple silicon and Xcode's command line tools, `tools/mac/build.sh` builds `Marea.app`, which runs full screen without a browser or internet.

- **Control + Command + F** switches the app between full screen and a window.
- **Command + O** shows your saved videos and photos (Movies, then Marea). **Command + Q** quits.
- Progress in the app and in the browser is kept separately.

## Controls

| Key | Action | Key | Action |
|---|---|---|---|
| W A S D or arrows | Drive or walk | Space | Handbrake, jump |
| Shift | Nitro, run | E | Get in or out, start a job |
| C | Camera | B | Look back |
| H | Horn | R | Radio station |
| L | Headlights | F | Flip or reset the car |
| T | Time of day | Y | Weather |
| M | Map | P | Photo mode |
| G | Replay and save a video | K | Film a showcase |
| N | Slow motion | J | Autopilot |
| V | 9:16 frame | U | Hide the display |
| Enter | Type a cheat code | Q | Fly lower |
| Esc | Pause and settings | | |

Gamepad and touch also work.

## Cheat codes

Press **Enter** while driving and type a word. The game slows down while you type. The pause menu has the same codes as buttons.

| Code | What happens |
|---|---|
| FLY | The car flies. W and S for speed, A and D to turn, Space up, Q down, Shift for nitro. Type it again to land. |
| TSUNAMI | A giant wave comes in from the sea and floods the city. Hold B to look at it. |
| TORNADO | A tornado comes down the street, picks up cars and can pick up yours |
| METEOR | Burning rocks fall around you for 26 seconds |
| BIG | Your car grows to four times its size and flattens traffic |
| MOON | Low gravity and a huge moon. Space jumps. |
| NAME | Drones write any name in the sky. It also goes on the number plate and some billboards. |
| RICH | One million dollars |
| NORMAL | Turns everything off |

A link can start one: add `?name=RAHUL` or `?code=TSUNAMI` to the game's address.

## Filming

The game always keeps the last 40 seconds you drove.

1. Drive, then press **G**. The replay films your drive again from new cameras.
2. Drag the two yellow handles to trim. **New cut** gives you a different edit. Pick one camera, a speed or a shape if you want to.
3. Press **Save video**. Every frame is drawn separately, so the file is a steady 60 fps even on a busy computer.

- Shapes: Reel 9:16, Post 4:5, Square 1:1 and Wide 16:9. The shorter side is 1080 pixels.
- Saved videos have the game's own sound and no radio, so you can add your own music.
- The map and speed are not in saved videos. To show them, press **V** for the 9:16 frame and record the screen.
- **K** films six ready-made scenes, then opens them in the replay editor. Esc leaves early.
- Film camera (press **C** until you reach it): keys **1** to **9** and **0** choose the shot.
- The app saves to Movies, then Marea. A browser saves to your downloads.
- To record the screen, put the game on the MacBook's own display. It runs at an even 60 there; an 85 Hz monitor does not match a 60 fps recording.


## Files

- `js/` game code, `css/` and `index.html` the page, `vendor/` three.js
- `assets/tex.pack.bin` all textures in one file, built from `assets/tex/` by `node tools/pack.mjs`
- `assets/models/` cars, props and people
- `js/camera.js` all cameras, `js/pace.js` even frame timing, `js/reel.js` replay, showcase and autopilot, `js/mp4.js` writes the video file
- `tools/` scripts that prepared the assets (run `npm install` there first)
- `tools/mac/` the Mac app. It holds its own copy of the game, so after changing any file run `tools/mac/build.sh` to rebuild `Marea.app`
- `CREDITS.md` who made the models and textures

## Credits

The 3D models are by other artists, mostly under CC BY 4.0. If you share or reuse the game, keep `CREDITS.md`.
