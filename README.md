# Hand Blocks

Build with 3D blocks using your bare hands. Your webcam tracks your fingers: pinch to pick a block up, open your fingers to drop it.

**[Play it now](https://hand-blocks-ivory.vercel.app)**

Video is processed in your browser. It is never recorded or uploaded.

## Play

1. Open [the game](https://hand-blocks-ivory.vercel.app) in Chrome or Edge on a computer with a webcam.
2. Click **Turn on camera** and allow camera access. The first load downloads about 20 MB.
3. Hold one hand up where the small camera preview can see it. White dots appear on your fingers when it is tracked.
4. Move your hand until the ring is over a block, then pinch your thumb and index finger together.
5. Move the block. A see-through copy shows where it will land.
6. Open your fingers to drop it.

### Hand controls

| Do this | What happens |
| --- | --- |
| Pinch a block in the bottom tray | Takes a new block |
| Pinch a block on the board | Picks it up |
| Open your fingers | Drops the block; it snaps to the grid and stacks |
| Twist your wrist while holding | Turns the block a quarter turn. Straighten your wrist before twisting again |
| Drop a block on the tray or off the board | Puts it away |
| Pinch empty space and move | Turns the view |
| Pinch empty space with both hands, then move them apart or together | Zooms in or out |
| Pinch a colour, **Undo**, **Clear** or **Sound** | Presses that button |

### Mouse and touch controls

Click **Play with the mouse**. Drag blocks to move them and drag empty space to turn the view. Scroll to zoom, press `R` while holding a block to turn it, and press `Ctrl+Z` to undo.

Your build is saved automatically in the browser you play in.

## If something goes wrong

| Problem | Try this |
| --- | --- |
| Camera access is blocked | Click the camera icon in the address bar, allow access, then try again |
| Camera is in use | Close Zoom, Teams or any other app using it |
| Hand is not found, or blocks drop by themselves | Add light in front of you, use a plain background, and keep your whole hand in view |
| Movement is slow | Close other heavy tabs and check that hardware acceleration is on in your browser settings |

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173. Browsers only allow the camera on `localhost` or `https`.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local version |
| `npm test` | Run the game logic tests |
| `npm run build` | Build the site into `dist/` |

## Deploy to Vercel

Every push to `main` updates the live site automatically. To deploy your own copy by hand:

```sh
npx vercel login
npx vercel --prod
```

The settings are already in `vercel.json`. No environment variables are needed.

## How it works

- [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points on each hand in every camera frame.
- `src/gesture.js` smooths those points and turns them into a cursor, a pinch and a wrist twist.
- `src/world.js` holds the block grid: aiming, stacking and falling.
- `src/scene.js` draws the world with [three.js](https://threejs.org).
- `src/main.js` connects them and handles picking up, dropping, undo and saving.
