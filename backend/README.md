# Jalali Editor Backend 🎬

Real backend for **Text to Video** and **Photo to Video** — Python FastAPI +
Pillow + ffmpeg. This is the **free test**: run it on any computer, no paid
server; real footage needs only a **free Pixabay key** (or an old Pexels key).

> Why a backend at all? GitHub Pages only hosts the front app. Rendering a
> real MP4 with a real voice inside needs a server. ShortGPT itself is a
> Python/Docker framework needing API keys; this backend is an original,
> simpler implementation of the same idea that works free first.

## What it does

| Endpoint | What |
|---|---|
| `GET /health` | Status, ffmpeg/voice readiness, which optional keys are present (booleans only) |
| `POST /text-to-video` | JSON `{title, script, voice?, background?, seconds_per_scene?, footage?, mode?, pexels_api_key?}` → 720×1280 MP4, scenes split by lines/sentences, burned captions, **edge-tts voice inside**. **Real footage default ON**: provider order is **Pexels first** when a Pexels key is available (env `PEXELS_API_KEY` or request `pexels_api_key`, used once, never logged/stored); if Pexels is rejected / finds nothing / downloads fail and env `PIXABAY_API_KEY` is set, it **falls back to Pixabay**; with only a Pixabay key it uses Pixabay directly. It searches by script keywords, downloads 2-4 clips (provider hosts only — `*.pexels.com` / `*.pixabay.com` — 60 MB / 45 s limits), trim/concat/crop to 720×1280, captions over footage; response adds `footage_status` (names the provider used) + `footage_sources` credits (creator, page URL, source). No key/no results/`footage:false` → animated gradient background with clear `footage_status` (`no_key`/`no_results`/`disabled`/`error`) |
| `POST /photo-to-video` | Multipart `photos[]` + `duration`, `motion` (zoomin/zoomout/panleft/panright/none), `caption`, `transition` (fade/slide/none), `aspect` (9:16/1:1/16:9), optional `audio` file → slideshow MP4 |
| `GET /download/{file}` | Download a rendered MP4 (files auto-delete after 1 hour) |

Limits: script ≤ 5000 chars / 20 scenes, video ≤ 120 s, ≤ 20 photos,
15 MB per photo, 25 MB audio. CORS allows the GitHub Pages app + localhost.

## Run locally (free test)

Needs Python 3.10+ and ffmpeg installed.

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 7860
```

Test it:

```bash
curl http://127.0.0.1:7860/health
PIXABAY_API_KEY=your_free_pixabay_key uvicorn app:app --host 0.0.0.0 --port 7860  # in another terminal, instead of the plain start above
curl -X POST http://127.0.0.1:7860/text-to-video \
  -H 'Content-Type: application/json' \
  -d '{"title":"Birds","script":"Create a Birds flying around on jungle"}'
# no key -> gradient fallback, footage_status starts with "no_key:"
curl -X POST http://127.0.0.1:7860/photo-to-video \
  -F photos=@photo1.jpg -F photos=@photo2.jpg \
  -F duration=3 -F motion=zoomin -F caption="My trip" -F transition=fade
```

Then in the Jalali Editor app: **Settings ⚙️ → Backend URL** → paste the
server address (e.g. `http://127.0.0.1:7860` on the same computer, or your
computer's LAN address like `http://192.168.1.5:7860` from the phone on the
same Wi-Fi) → **Test connection**. After that, Text/Photo to Video Export
tabs get a working **Make with backend** button.

⚠️ Phone note: the GitHub Pages app is HTTPS, so a plain `http://` backend
on your LAN may be blocked by the browser as mixed content. Local test on a
computer works; for phone use, deploy with HTTPS (below).

## Deploy later (when ready to pay)

**Hugging Face Spaces (recommended, ~$9/month PRO):** create a Docker Space,
push this `backend/` folder as the Space root (Dockerfile already listens on
7860), set secrets in Space settings if you add keys.

**Render:** new Web Service from this repo, root directory `backend`,
Docker environment. Usable size is the $25/month instance (1 CPU / 2 GB);
the $7 / 512 MB size is too small for video rendering and will crash.

## API keys

**`PIXABAY_API_KEY` (recommended, free)** enables **real footage** in
Text to Video. Pexels has paused issuing new API keys, so for a new free
key use Pixabay: sign up free at **pixabay.com**, open
**pixabay.com/api/docs** (your key is shown on that page), then put it in
**Render → your service → Environment** as `PIXABAY_API_KEY` and let it
redeploy. Never send the key in chat. The backend reads it from the
server environment only; it is never logged or returned.

`PEXELS_API_KEY` still works if you already have an old Pexels key: set
it as a server secret, OR paste it in the app (Settings ⚙️ → Real
footage) — the app sends it to your backend per request; the backend
uses it once and never logs/stores it. When both keys exist, Pexels is
tried first and Pixabay is the automatic fallback.

`GEMINI_API_KEY` / `OPENAI_API_KEY` are read if present but not used yet
(AI script writing stub). Voice uses free edge-tts. Never commit real
keys; `.env.example` lists names only.

## Files

- `app.py` — the whole backend
- `requirements.txt`, `Dockerfile`, `.env.example`, `.gitignore`
- `outputs/` — rendered videos (auto-cleaned, not committed)
