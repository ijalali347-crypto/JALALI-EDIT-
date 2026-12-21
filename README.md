# Jalali Editor 🎬🖼️🎙️✍️

A free photo, video, voice-effects, text-to-video and photo-to-video editor that runs in the phone browser.
**Everything stays on your device** by default — no upload, no account.
Optional backend (below) renders real MP4s on **your own** server.

## v11 Bento Grid home
Home screen redesigned as a Bento Grid: varied-size rounded sky tiles for
New project, search, Photo (large), Video, Voice, Text to Video, Photo to
Video, Quick templates, Recent, Settings and privacy. All editor functions,
backend, settings and storage unchanged; editor previews stay pinned.

## v10 Pixabay real-footage fallback
Pexels has paused issuing new API keys, so real footage now also works
with a **free Pixabay key**: sign up free at **pixabay.com**, open
**pixabay.com/api/docs** (your key is shown there), and put it in
**Render → Environment** as `PIXABAY_API_KEY` — never send it in chat.
Backend order: Pexels first if a Pexels key exists (old key in app
Settings ⚙️ or `PEXELS_API_KEY` in Render), automatic Pixabay fallback
if Pexels is rejected / finds nothing / downloads fail, Pixabay direct
if it is the only key. Settings ⚙️ explains the steps in plain words,
the connection check says **Real footage ready** when either key is
present, and clip credits name the actual source (Pixabay or Pexels).
No key at all = colour background, with the status saying why.

## v9 Render backend pre-connected
The app now defaults to the owner's Render backend
**https://jalali-edit.onrender.com** — Settings ⚙️ shows it already
filled in and checks the connection when Settings opens (and on
**Test connection**), so **Make with backend** in Text/Photo to Video
works without pasting a URL. The address stays editable: type a
different server to use that instead, or clear it to stay on-device
(clearing is remembered). Free Render sleeps when idle, so the first
check/render can take up to a minute to wake.

## v8 templates + richer tools
- **Home:** search tools by word (photo/video/voice/cartoon…) and
  **Quick templates** — Reel 9:16, Story 9:16, YouTube 16:9, Square 1:1 —
  each opens the right editor with the shape already set.
- **Photo:** 6 more presets (Golden, Sky Pop, Food, Night, B&W Film,
  Peach), **Beauty smooth** (gentle blur blend), **Vignette**,
  **Sharpen** (crisp contrast overlay), and text **background pill**
  toggle. All undoable.
- **Video:** **fade in/out** sliders (preview + export), text animation
  (fade/slide/zoom/pulse, preview + export), **background music** file
  mixed under video sound in export with its own volume, and a clear
  **Save cover frame** button (frame-as-photo / frame→photo editor kept).
- **Voice:** new effects **Child 🧒, Old man 👴, Telephone ☎️,
  Underwater 🌊** (same effect graph in preview and WAV export) plus
  **background music** loop with volume, mixed into preview and export.
- **Text/Photo to Video:** one-tap templates **Kids cartoon, Ship,
  Funny, News** (background/motion/filter/caption/sample script) and
  caption styles (Bold white, Yellow pop, Sky pill, Kids big, News bar).
- **Polish:** loading overlay for backend/photo-open/WAV work, clearer
  empty/search states, toast live region, tab/chip ARIA states,
  visible keyboard focus, reduced-motion support.

## v7 real footage (Pexels)
Text to Video **Make with backend** now uses **real footage** by default:
write "Birds flying around on jungle" and the backend searches Pexels
Videos for those keywords, downloads 2-4 portrait clips, crops to
720x1280, burns captions over the footage and muxes the voice.
Needs a **free Pexels API key** (pexels.com/api): paste it in
**Settings ⚙️ → Real footage (Pexels)** — saved on the phone only, sent
only to your own backend. Toggle **Real footage** in the Script tab
(default ON). No key / no results = colour-gradient background, and the
status message says exactly why (`footage_status`). Clip credits are
returned in `footage_sources` and shown in the app.

## v6 real backend (free test)
New `backend/` folder: Python FastAPI + Pillow + ffmpeg server for real
**Text to Video** (720×1280 MP4, burned captions, edge-tts voice *inside*
the video) and **Photo to Video** (zoom/pan slideshow MP4). Free test:
run it on any computer, **no paid server, no API keys required** —
see `backend/README.md`. In the app: **Settings ⚙️ → Backend URL** →
paste server address → **Test connection**, then use
**🖥️ Make with backend** in the Text/Photo to Video Export tabs.
No backend connected = everything still works in the browser as before.
Deploy later on Hugging Face PRO (~$9/month) or Render. Pexels key is
used for real footage (v7); Gemini/OpenAI keys remain optional stubs.

## v5 text to video + photo to video
New home cards: **Text to Video** and **Photo to Video** (idea inspired by
the ShortGPT concept — original browser-only implementation, no ShortGPT
code/logo, no API keys, nothing uploaded).

- **Text to Video:** title + script (one scene per line, or sentences),
  auto scene time by words or manual seconds/scene, backgrounds
  (Sky/Sunset/Ocean/Night/White/Black), caption size/colour/position,
  fade/slide/zoom text animation, browser voice preview
  (voice/speed/pitch), 9:16 canvas export with progress.
  Honest limit: browser speech plays in preview but cannot be recorded
  into the export, so export is silent unless you add a recorded/uploaded
  audio file — that file is mixed into the exported video.
- **Photo to Video:** add many photos, reorder/remove, seconds per photo,
  Ken Burns motion (zoom in/out, pan left/right, none), fade/slide/no
  transition, filter presets, caption, 9:16 / 1:1 / 16:9, optional
  music/voice audio file mixed into export, progress + download.

## v4 settings
Clean home screen: logo, New project and Photo/Video/Voice cards only.
Recent projects, the simple How to use guide, version, install button and
clear-recents now live in **Settings** (gear ⚙️ top-right). New sky logo
ships as `icon-v4.svg` so phones drop the old cached logo.

## v3 design
New sky-blue logo and sky colour design: sky gradient home, light airy
bottom sheet with sky active tabs, and a dark preview frame so photo and
video colours stay true. Preview stays pinned on top while you edit — it
never scrolls away. Tools are in a bottom sheet with a tab bar (Filters /
Adjust / Crop / Text / Stickers / Draw / Frame), filter thumbnails update
the photo live, and the home screen has a big **New project** button.
Same layout and features as v2, new logo and colours.

## What it does

### 🖼️ Photo Editor
- Filters: brightness, contrast, colour, hue, blur, sepia, black & white + one-tap presets (Vivid, Warm, Cool, Mono, Vintage, Drama, Soft)
- Crop: Free, 1:1, 4:5, 9:16 (Reel), 16:9
- Rotate, flip, frame/border with size
- Text overlay (size, colour, position), emoji stickers (tap photo to move), draw/brush
- Undo, reset, export PNG or JPG

### 🎬 Video Editor
- Trim start/end, speed 0.5× / 1× / 1.5× / 2×, volume and mute
- Live filters + presets, text overlay, shape 9:16 / 1:1 / 16:9 / original
- Save any frame as a photo, or send the frame to the Photo Editor
- Export the finished video (WebM or MP4, whichever the browser supports).
  Export records in real time — a 30-second clip takes about 30 seconds.
  Keep the page open while exporting. Best in Chrome on Android.

### 🎙️ Voice Effects
- Record your voice (microphone permission) or open an audio file
- Effects: Normal, Chipmunk 🐿️, Deep voice 🦁, Robot 🤖, Echo 🏔️, Hall/Reverb 🏛️, Slow 🐢, Fast ⚡, Child 🧒, Old man 👴, Telephone ☎️, Underwater 🌊 + background music mix
- Waveform view, trim start/end, play preview, export WAV

## Install on your phone
Open the GitHub Pages link in Chrome → menu ⋮ → **Install app / Add to Home screen**.
It then opens like a normal app and works offline after the first load.

## Notes / honest limits
- Video export depends on the phone browser (`MediaRecorder`). If it is not
  supported, the app says so clearly instead of failing silently.
- Sound is captured into exported video when the browser allows it; if not,
  the app tells you the export has no sound.
- Recent projects list stores only file name + time on the phone — never the file.

## Files
- `index.html` — the app screens
- `styles-v11.css` — design
- `app-v11.js` — all editor logic
- `backend/` — optional real-rendering server (FastAPI + ffmpeg)
- `manifest.webmanifest`, `sw.js`, `icon-v4.svg` — installable PWA

Version: **v11**
