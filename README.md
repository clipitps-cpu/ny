# Our 2026 Rewind → 2027 ✦

A cinematic, mobile-first New Year montage, Wrapped-style story rewind, live midnight countdown, interactive flip cards, wax-seal love letter, and floating wish lanterns — built as a zero-build static website you can open locally or deploy in 60 seconds.

## What's Inside

- **Opening Cinema Curtain** — primes sound smoothly on phones and launches subtle midnight sparks.
- **Live 2027 Countdown** — automatically transforms into a *"Happy New Year, 2027"* celebration with grand fireworks at `00:00:00` (and stays celebratory anytime after midnight).
- **"2026 Wrapped" Interactive Story** — full-screen tap-through / swipeable chapters with progress bars, hold-to-pause, stats, vinyl soundtrack slide, and finale trigger.
- **Cinematic Photo Montage** — slow Ken Burns auto-playing reel (with blurred backdrop framing so portrait phone photos never get cropped awkwardly), Polaroid grid view, swipeable lightbox, and heart reactions.
- **"Reasons I Love You" Flip Cards** — 3D tactile flip cards with reveal counter, Shuffle, and Reveal All.
- **Midnight Love Letter** — sealed wax-envelope animation opening onto gilded midnight stationery.
- **2027 Bucket List & Wish Lanterns** — lock in promises with a golden star and release glowing wish lanterns into the sky.
- **Background Music Player** — supports your own MP3 (`assets/music.mp3` or uploaded inside Edit Mode), with a soft ambient midnight music-box fallback if no MP3 is added yet.
- **In-Browser Studio Edit Mode** — tap the subtle pencil icon (or press `E`, or open `index.html?edit=1`) to customize names, dates, messages, upload photos straight from your phone/laptop, reorder frames, and export a ready-to-publish `config.js`.

## Quick Start (3 Steps)

1. **Preview immediately:** Double-click `index.html` to open it in any browser (or serve it with any local server).
2. **Personalize:** Either:
   - Click the **pencil icon** in the site (or open `index.html?edit=1`), customize everything visually, upload photos/music, then go to the **Save** tab and click **Download `config.js`** to replace the file in this folder.
   - Or edit `config.js` directly in any text editor and drop your own photos into `assets/photos/` and your song at `assets/music.mp3`.
3. **Share it cleanly:**
   - Before deploying, uncheck **"Show floating Edit pencil button"** in Edit Mode (or set `showEditButton: false` in `config.js`), or simply append `?view=1` to the link you send her.
   - **Free 60-second hosting:** Drag this entire folder onto [Netlify Drop](https://app.netlify.com/drop), deploy with Vercel, or push to GitHub Pages.

## Tips for Best Mobile Experience

- Add `assets/music.mp3` before deploying if you want your custom song included on every device (browser-uploaded audio stays only in the browser where you uploaded it).
- Photos uploaded inside Edit Mode can be **embedded directly inside `config.js`** via the checkbox in the **Save** tab — no extra folder copying needed!
- On iOS/Android, tapping **"Begin Our Rewind"** unlocks smooth audio playback immediately.
