"""Jalali Editor backend — real backend (free-test friendly).

FastAPI + Pillow frame rendering + ffmpeg encoding.
- GET  /health
- POST /text-to-video   JSON {title, script, voice?, background?,
                               seconds_per_scene?, footage?, mode?,
                               pexels_api_key?}
- POST /photo-to-video  multipart photos[] + duration/motion/caption/transition/aspect (+ optional audio)
- GET  /download/{file}

Text to Video real-footage mode (default ON): the backend searches for
the script's keywords (e.g. "birds flying jungle"), downloads 2-4 clips,
crops them to 720x1280, burns the captions over the footage and muxes
the edge-tts voice. Provider order: Pexels first when a Pexels key is
available; if Pexels is rejected / finds nothing / downloads fail and a
Pixabay key is set, it falls back to Pixabay. With only a Pixabay key it
uses Pixabay directly. (Pexels has paused issuing new API keys, so
Pixabay is the recommended free key for new users.) Without any key (or
with no results) it falls back to the colour-gradient background and
footage_status says exactly why — never silently.

The Pexels key comes from the PEXELS_API_KEY environment variable, or
from the request body (free test: the app sends the user's own key from
Settings to their own backend). A request-body key is used for that one
request only: never logged, never stored, never returned. The Pixabay
key comes only from the PIXABAY_API_KEY environment variable (server
secret, e.g. Render Environment); Pixabay's API takes it as a query
parameter, so error messages here never include request URLs.
Voice: edge-tts if installed and internet works; otherwise silent track
with a clear voice_status. No secrets live in this code.
"""
import asyncio
import io
import json
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = Path(os.environ.get("OUTPUT_DIR", BASE_DIR / "outputs"))
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

W, H, FPS = 720, 1280, 24
MAX_SCRIPT_CHARS = 5000
MAX_SCENES = 20
MAX_TOTAL_SECONDS = 120
MAX_PHOTOS = 20
MAX_PHOTO_BYTES = 15 * 1024 * 1024
MAX_AUDIO_BYTES = 25 * 1024 * 1024
RENDER_TIMEOUT = 300  # seconds per ffmpeg run
OUTPUT_TTL = 3600  # delete rendered files older than 1 hour

# Real footage (Pexels / Pixabay) limits.
PEXELS_SEARCH_URL = "https://api.pexels.com/videos/search"
PIXABAY_SEARCH_URL = "https://pixabay.com/api/videos/"
PEXELS_TIMEOUT = 20  # seconds per API search
PIXABAY_TIMEOUT = 20  # seconds per API search
CLIP_DOWNLOAD_TIMEOUT = 45  # seconds per clip download
MAX_CLIP_BYTES = 60 * 1024 * 1024
MAX_FOOTAGE_CLIPS = 4
STOPWORDS = {
    "a", "an", "the", "create", "make", "generate", "show", "video",
    "please", "of", "on", "in", "at", "to", "for", "with", "and", "or",
    "is", "are", "was", "were", "be", "it", "its", "this", "that",
    "around", "about", "me", "my", "i", "you", "we", "they", "he",
    "she", "there", "here", "very", "really", "some", "any",
}

BACKGROUNDS = {
    "sky": ("#7dd3fc", "#0284c7", "#075985"),
    "sunset": ("#fda4af", "#f97316", "#7c2d12"),
    "ocean": ("#67e8f9", "#0891b2", "#164e63"),
    "night": ("#1e293b", "#0f172a", "#020617"),
    "white": ("#ffffff", "#f0f9ff", "#e0f2fe"),
    "black": ("#27272a", "#09090b", "#000000"),
}
DEFAULT_VOICE = "en-US-AriaNeural"

app = FastAPI(title="Jalali Editor Backend", version="8.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://ijalali347-crypto.github.io",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:5500",
        "http://127.0.0.1:5500",
    ],
    allow_origin_regex=r"https://[a-z0-9-]+\.github\.io",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------- helpers
def find_font(bold=True):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf" if bold
        else "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return path
    return None


FONT_BOLD = find_font(True)
FONT_REG = find_font(False)


def font(size, bold=True):
    path = FONT_BOLD if bold else FONT_REG
    if path:
        return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def hex_rgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def split_scenes(script):
    lines = [ln.strip() for ln in script.splitlines() if ln.strip()]
    if len(lines) > 1:
        return lines
    parts = re.split(r"(?<=[.!?])\s+", script.strip())
    return [p.strip() for p in parts if p.strip()]


def scene_seconds(text, manual=None):
    if manual:
        return max(1.0, min(10.0, float(manual)))
    words = max(1, len(text.split()))
    return max(2.0, min(7.0, 1.2 + words * 0.42))


def cleanup_outputs():
    now = time.time()
    for path in OUTPUT_DIR.glob("*"):
        try:
            if path.is_file() and now - path.stat().st_mtime > OUTPUT_TTL:
                path.unlink()
        except OSError:
            pass


def probe_duration(path):
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "csv=p=0", str(path)],
            capture_output=True, text=True, timeout=30)
        return float(out.stdout.strip())
    except Exception:
        return 0.0


def wrap_text(draw, text, fnt, max_width):
    words, lines, cur = text.split(), [], ""
    for word in words:
        trial = (cur + " " + word).strip()
        if draw.textlength(trial, font=fnt) <= max_width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def draw_caption(img, text, size=64, cy_ratio=0.5, fill="#ffffff"):
    draw = ImageDraw.Draw(img, "RGBA")
    fnt = font(size, bold=True)
    lines = wrap_text(draw, text, fnt, img.width - 96)
    line_h = int(size * 1.25)
    y = img.height * cy_ratio - (len(lines) - 1) * line_h / 2
    for line in lines:
        draw.text((img.width / 2, y), line, font=fnt, anchor="mm",
                  fill=fill, stroke_width=max(3, size // 12),
                  stroke_fill=(0, 0, 0, 160))
        y += line_h
    return img


def gradient_bg(name, width=W, height=H):
    cols = [hex_rgb(c) for c in BACKGROUNDS.get(name, BACKGROUNDS["sky"])]
    img = Image.new("RGB", (width, height))
    px = img.load()
    # Build one column, then stretch — fast.
    col = Image.new("RGB", (1, height))
    cpx = col.load()
    for y in range(height):
        t = y / max(1, height - 1)
        if t < 0.55:
            a, b, tt = cols[0], cols[1], t / 0.55
        else:
            a, b, tt = cols[1], cols[2], (t - 0.55) / 0.45
        cpx[0, y] = tuple(int(a[i] + (b[i] - a[i]) * tt) for i in range(3))
    return col.resize((width, height))


def encode_frames(frame_iter, total_seconds, audio_path, out_path,
                  width=W, height=H):
    """Pipe raw RGB frames into ffmpeg; mux audio (or silence)."""
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{width}x{height}", "-r", str(FPS), "-i", "-",
    ]
    if audio_path:
        cmd += ["-i", str(audio_path)]
    else:
        cmd += ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100"]
    cmd += [
        "-t", f"{total_seconds:.2f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
        "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
        "-shortest", "-movflags", "+faststart", str(out_path),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        for frame in frame_iter:
            proc.stdin.write(frame.tobytes())
        proc.stdin.close()
        err = proc.stderr.read().decode(errors="replace")
        proc.wait(timeout=RENDER_TIMEOUT)
    except (BrokenPipeError, subprocess.TimeoutExpired) as exc:
        proc.kill()
        raise HTTPException(500, f"Video render failed: {exc}")
    if proc.returncode != 0:
        raise HTTPException(500, f"ffmpeg failed: {err[-400:]}")


def make_voice(scenes, voice, work_dir):
    """Per-scene edge-tts. Returns (audio_path, durations, status)."""
    try:
        import edge_tts  # noqa: F401
    except ImportError:
        return None, None, "silent: edge-tts not installed on server"

    async def synth(text, path):
        import edge_tts
        # Behind a corporate/sandbox proxy aiohttp needs it explicitly;
        # on a normal server no proxy env is set and this is a no-op.
        proxy = (os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
                 or None)
        connector = None
        if proxy and os.environ.get("ALLOW_INSECURE_TTS") == "1":
            # Local sandbox test only (MITM proxy breaks certs).
            # Never set ALLOW_INSECURE_TTS on a real server.
            import ssl

            import aiohttp
            import edge_tts.communicate as _comm
            connector = aiohttp.TCPConnector(ssl=False)
            _comm.SSL_CTX = ssl._create_unverified_context()
        await edge_tts.Communicate(
            text, voice or DEFAULT_VOICE, proxy=proxy,
            connector=connector).save(str(path))

    parts, durations = [], []
    try:
        for i, scene in enumerate(scenes):
            part = work_dir / f"voice-{i}.mp3"
            asyncio.run(asyncio.wait_for(synth(scene, part), timeout=60))
            dur = probe_duration(part)
            if dur <= 0:
                raise RuntimeError("empty voice file")
            parts.append(part)
            durations.append(max(2.0, dur + 0.35))
    except Exception as exc:  # no internet, bad voice name, service down…
        return None, None, f"silent: voice failed ({type(exc).__name__})"

    # Concatenate with small silence padding per scene to match durations.
    inputs, filters = [], []
    for i, (part, dur) in enumerate(zip(parts, durations)):
        inputs += ["-i", str(part)]
        filters.append(f"[{i}:a]apad=whole_dur={dur:.2f}[a{i}]")
    concat_in = "".join(f"[a{i}]" for i in range(len(parts)))
    filters.append(f"{concat_in}concat=n={len(parts)}:v=0:a=1[out]")
    merged = work_dir / "voice-merged.m4a"
    cmd = (["ffmpeg", "-y", "-v", "error"] + inputs +
           ["-filter_complex", ";".join(filters), "-map", "[out]",
            "-c:a", "aac", "-b:a", "128k", str(merged)])
    res = subprocess.run(cmd, capture_output=True, text=True,
                         timeout=RENDER_TIMEOUT)
    if res.returncode != 0:
        return None, None, "silent: voice merge failed"
    return merged, durations, f"voice: edge-tts ({voice or DEFAULT_VOICE})"


# ---------------------------------------------------------------- footage
def footage_keywords(text, limit=6):
    """'Create a Birds flying around on jungle' -> 'birds flying jungle'."""
    words = re.findall(r"[a-z0-9']+", (text or "").lower())
    kept = [w for w in words if w not in STOPWORDS and len(w) > 1]
    seen, out = set(), []
    for w in kept:
        if w not in seen:
            seen.add(w)
            out.append(w)
    return " ".join(out[:limit])


def pexels_search(query, api_key):
    """One Pexels Videos search. Returns list of video dicts (may be [])."""
    params = urllib.parse.urlencode({
        "query": query, "per_page": 15,
        "orientation": "portrait", "size": "medium",
    })
    req = urllib.request.Request(
        f"{PEXELS_SEARCH_URL}?{params}",
        headers={"Authorization": api_key,
                 "User-Agent": "JalaliEditorBackend/8"})
    with urllib.request.urlopen(req, timeout=PEXELS_TIMEOUT) as resp:
        data = json.loads(resp.read().decode("utf-8", "replace"))
    videos = data.get("videos") if isinstance(data, dict) else None
    return videos if isinstance(videos, list) else []


def pick_video_file(video):
    """Best downloadable file: portrait first, 540-1080 wide preferred."""
    files = [f for f in (video.get("video_files") or [])
             if isinstance(f, dict) and f.get("link")]
    if not files:
        return None

    def score(f):
        w, h = int(f.get("width") or 0), int(f.get("height") or 0)
        portrait = 0 if h >= w else 1
        if 540 <= w <= 1080:
            size = 0
        elif w > 1080:
            size = 1
        else:
            size = 2
        return (portrait, size, abs(w - 720))

    return sorted(files, key=score)[0]


def _valid_provider_file_url(url, domain):
    """Only https URLs on the provider's own hosts may be downloaded."""
    try:
        parts = urllib.parse.urlparse(url or "")
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    return (parts.scheme == "https"
            and (host == domain or host.endswith("." + domain)))


def valid_pexels_file_url(url):
    """Only https URLs on Pexels' own file hosts may be downloaded."""
    return _valid_provider_file_url(url, "pexels.com")


def valid_pixabay_file_url(url):
    """Only https URLs on Pixabay's own hosts (cdn.pixabay.com etc.)."""
    return _valid_provider_file_url(url, "pixabay.com")


def pixabay_search(query, api_key):
    """One Pixabay Videos search. Returns list of hit dicts (may be []).

    Pixabay's API design takes the key as a query parameter. Callers
    must never put the request URL in logs or error messages.
    """
    params = urllib.parse.urlencode({
        "key": api_key, "q": query, "per_page": 15,
        "safesearch": "true",
    })
    req = urllib.request.Request(
        f"{PIXABAY_SEARCH_URL}?{params}",
        headers={"User-Agent": "JalaliEditorBackend/8"})
    with urllib.request.urlopen(req, timeout=PIXABAY_TIMEOUT) as resp:
        data = json.loads(resp.read().decode("utf-8", "replace"))
    hits = data.get("hits") if isinstance(data, dict) else None
    return hits if isinstance(hits, list) else []


def pick_pixabay_file(hit):
    """Best Pixabay variant for the 720x1280 crop-fill render.

    Pixabay is mostly landscape, so sharpness after cropping is set by
    height: a 1280x720 clip crops far sharper than a 640x360 one.
    Prefer the smallest variant that is already sharp enough
    (quality >= 0.55, i.e. about 720p landscape or 400px-wide
    portrait); if none is, take the sharpest available.
    """
    videos = hit.get("videos") if isinstance(hit, dict) else None
    if not isinstance(videos, dict):
        return None
    files = [f for f in videos.values()
             if isinstance(f, dict) and f.get("url")]
    if not files:
        return None

    def quality(f):
        w, h = int(f.get("width") or 0), int(f.get("height") or 0)
        return min(w / 720.0, h / 1280.0) if w and h else 0.0

    sharp = [f for f in files if quality(f) >= 0.55]
    if sharp:
        return sorted(sharp,
                      key=lambda f: (int(f.get("size") or 0),
                                     quality(f)))[0]
    return sorted(files, key=quality)[-1]


def _pexels_items(query, api_key):
    """Normalised Pexels results: id/link/creator/page_url dicts."""
    items = []
    for video in pexels_search(query, api_key):
        if not isinstance(video, dict):
            continue
        vfile = pick_video_file(video)
        if not vfile or not valid_pexels_file_url(vfile["link"]):
            continue
        user = video.get("user") or {}
        items.append({
            "id": video.get("id"),
            "link": vfile["link"],
            "creator": user.get("name") or "Pexels creator",
            "creator_url": user.get("url") or "",
            "page_url": video.get("url") or "",
        })
    return items


def _pixabay_items(query, api_key):
    """Normalised Pixabay results: id/link/creator/page_url dicts."""
    items = []
    for hit in pixabay_search(query, api_key):
        if not isinstance(hit, dict):
            continue
        vfile = pick_pixabay_file(hit)
        if not vfile or not valid_pixabay_file_url(vfile["url"]):
            continue
        user = str(hit.get("user") or "").strip()
        user_id = str(hit.get("user_id") or "").strip()
        creator_url = ""
        if re.fullmatch(r"[A-Za-z0-9_-]+", user) and user_id.isdigit():
            creator_url = f"https://pixabay.com/users/{user}-{user_id}/"
        page_url = hit.get("pageURL") or ""
        if not valid_pixabay_file_url(page_url):
            page_url = ""
        items.append({
            "id": hit.get("id"),
            "link": vfile["url"],
            "creator": user or "Pixabay creator",
            "creator_url": creator_url,
            "page_url": page_url,
        })
    return items


def download_clip(url, dest, source="Pexels"):
    """Stream a footage clip to dest with size/time limits. Returns bytes.

    Only the named provider's own https hosts are allowed.
    """
    valid = (valid_pixabay_file_url if source == "Pixabay"
             else valid_pexels_file_url)
    if not valid(url):
        raise ValueError(f"not a {source} file URL")
    req = urllib.request.Request(
        url, headers={"User-Agent": "JalaliEditorBackend/8"})
    total = 0
    with urllib.request.urlopen(req, timeout=CLIP_DOWNLOAD_TIMEOUT) as resp:
        ctype = (resp.headers.get("Content-Type") or "").lower()
        if ctype and not (ctype.startswith("video/")
                          or "octet-stream" in ctype):
            raise ValueError(f"unexpected content type {ctype[:40]}")
        with open(dest, "wb") as fh:
            while True:
                chunk = resp.read(256 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_CLIP_BYTES:
                    raise ValueError("clip too big")
                fh.write(chunk)
    if total == 0 or probe_duration(dest) <= 0:
        raise ValueError("downloaded clip is not a readable video")
    return total


def _fetch_from_provider(source, items_fn, api_key, queries, wanted, work):
    """Search + download clips from one provider.

    Returns (clips, sources, status) like fetch_footage. Error text
    never includes request URLs, so a query-string key cannot leak.
    """
    picked, used_ids = [], set()
    try:
        for query in queries[:MAX_FOOTAGE_CLIPS]:
            for item in items_fn(query, api_key):
                if item["id"] in used_ids:
                    continue
                used_ids.add(item["id"])
                picked.append((query, item))
                break
            if len(picked) >= wanted:
                break
        if len(picked) < min(2, wanted):
            # Top up from the first query with different clips.
            for item in items_fn(queries[0], api_key):
                if len(picked) >= wanted:
                    break
                if item["id"] in used_ids:
                    continue
                used_ids.add(item["id"])
                picked.append((queries[0], item))
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            hint = ("check key in Settings" if source == "Pexels"
                    else "check PIXABAY_API_KEY in Render Environment")
            return [], [], f"error: {source} key rejected ({hint})"
        return [], [], f"error: {source} search failed (HTTP {exc.code})"
    except Exception as exc:
        return [], [], f"error: {source} search failed ({type(exc).__name__})"

    if not picked:
        return [], [], (f"no_results: {source} found no footage for "
                        f"'{queries[0]}' — try simpler words")

    clips, sources = [], []
    for i, (query, item) in enumerate(picked):
        dest = work / f"footage-{i}.mp4"
        try:
            download_clip(item["link"], dest, source=source)
        except Exception:
            continue  # one bad clip must not kill the whole video
        clips.append(dest)
        sources.append({
            "source": source,
            "query": query,
            "page_url": item["page_url"],
            "creator": item["creator"],
            "creator_url": item["creator_url"],
        })
    if not clips:
        return [], [], f"error: {source} footage clips could not be downloaded"
    status = (f"used: {len(clips)} real {source} clip(s) for "
              f"'{queries[0]}'")
    return clips, sources, status


def fetch_footage(scenes, title, api_key, work, pixabay_key=""):
    """Search + download 2-4 clips for the script.

    Provider order: Pexels first if a Pexels key exists (env or
    request); on rejection / no results / download failure, fall back
    to Pixabay if a Pixabay key is set. Only Pixabay key -> Pixabay
    directly. Returns (clips, sources, status): clips = local Paths,
    sources = credit dicts naming the provider. On any failure clips
    is [] and status explains why, so the caller can fall back to the
    gradient background honestly.
    """
    queries = []
    for scene in scenes:
        q = footage_keywords(scene)
        if q and q not in queries:
            queries.append(q)
    if not queries:
        q = footage_keywords(title)
        if q:
            queries.append(q)
    if not queries:
        return [], [], "no_results: no searchable words in script"

    # One clip per distinct scene query (max 4); a single-scene script
    # gets up to 3 clips of the same subject so footage keeps moving.
    wanted = MAX_FOOTAGE_CLIPS if len(queries) > 1 else 3
    attempts = []
    if api_key:
        attempts.append(("Pexels", _pexels_items, api_key))
    if pixabay_key:
        attempts.append(("Pixabay", _pixabay_items, pixabay_key))
    if not attempts:
        return [], [], "no_key: no footage API key"

    failures = []
    for source, items_fn, key in attempts:
        clips, sources, status = _fetch_from_provider(
            source, items_fn, key, queries, wanted, work)
        if clips:
            return clips, sources, status
        failures.append(status)
    if len(failures) == 1:
        return [], [], failures[0]
    # Both providers failed: say so plainly, keep the first prefix.
    prefix, _, _ = failures[0].partition(":")
    details = "; ".join(f.partition(": ")[2] or f for f in failures)
    return [], [], f"{prefix}: {details}"


def caption_overlay_png(scene, title, idx, count):
    """Transparent caption layer burned over footage (lower third)."""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # soft dark band behind caption so white text reads on any footage
    band = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    bd.rectangle([0, int(H * 0.62), W, H], fill=(0, 0, 0, 110))
    layer.alpha_composite(band.filter(ImageFilter.GaussianBlur(40)))
    draw_caption(layer, scene, size=58, cy_ratio=0.80)
    if title.strip():
        draw_caption(layer, title.strip(), size=44, cy_ratio=0.08)
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle([36, H - 56, W - 36, H - 46], 5,
                        fill=(255, 255, 255, 90))
    return layer


def render_footage_video(clips, scenes, durations, title, audio_path,
                         out_path, work):
    """Trim/concat/crop clips to 720x1280, burn captions, mux audio."""
    total = sum(durations)
    seg = total / len(clips)
    cmd = ["ffmpeg", "-y", "-v", "error"]
    for clip in clips:
        cmd += ["-stream_loop", "-1", "-i", str(clip)]
    overlay_paths = []
    for i, scene in enumerate(scenes):
        p = work / f"overlay-{i}.png"
        caption_overlay_png(scene, title, i, len(scenes)).save(p)
        overlay_paths.append(p)
        cmd += ["-i", str(p)]
    audio_idx = len(clips) + len(overlay_paths)
    if audio_path:
        cmd += ["-i", str(audio_path)]
    else:
        cmd += ["-f", "lavfi", "-i",
                "anullsrc=channel_layout=stereo:sample_rate=44100"]

    filters = []
    for i in range(len(clips)):
        filters.append(
            f"[{i}:v]trim=duration={seg:.2f},setpts=PTS-STARTPTS,"
            f"scale={W}:{H}:force_original_aspect_ratio=increase,"
            f"crop={W}:{H},fps={FPS},setsar=1[v{i}]")
    concat_in = "".join(f"[v{i}]" for i in range(len(clips)))
    filters.append(f"{concat_in}concat=n={len(clips)}:v=1:a=0[base]")
    cur, start = "base", 0.0
    for i, dur in enumerate(durations):
        end = start + dur
        nxt = f"ov{i}"
        filters.append(
            f"[{cur}][{len(clips) + i}:v]overlay=0:0:"
            f"enable='between(t,{start:.2f},{end:.2f})'[{nxt}]")
        cur, start = nxt, end
    filters.append(
        f"[{cur}]drawbox=x=36:y={H - 56}:"
        f"w='(iw-72)*min(t/{total:.2f},1)':h=10:color=white@0.92:t=fill,"
        f"format=yuv420p[vout]")
    cmd += ["-filter_complex", ";".join(filters),
            "-map", "[vout]", "-map", f"{audio_idx}:a",
            "-t", f"{total:.2f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
            "-r", str(FPS), "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
            "-shortest", "-movflags", "+faststart", str(out_path)]
    res = subprocess.run(cmd, capture_output=True, text=True,
                         timeout=RENDER_TIMEOUT)
    if res.returncode != 0:
        raise RuntimeError(f"footage render failed: {res.stderr[-300:]}")


# ---------------------------------------------------------------- routes
@app.get("/health")
def health():
    try:
        import edge_tts  # noqa: F401
        voice_ready = True
    except ImportError:
        voice_ready = False
    return {
        "ok": True,
        "service": "jalali-editor-backend",
        "version": "8.0.0",
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "edge_tts_installed": voice_ready,
        "keys_present": {  # booleans only — never the values
            "gemini": bool(os.environ.get("GEMINI_API_KEY")),
            "openai": bool(os.environ.get("OPENAI_API_KEY")),
            "pexels": bool(os.environ.get("PEXELS_API_KEY")),
            "pixabay": bool(os.environ.get("PIXABAY_API_KEY")),
        },
        "footage": ("real footage: Pexels first when a Pexels key is "
                    "available (server env or sent by the app), Pixabay "
                    "fallback (or direct) when PIXABAY_API_KEY is set "
                    "on the server; gradient fallback with "
                    "footage_status otherwise"),
    }


class TextToVideoRequest(BaseModel):
    title: str = Field(default="", max_length=120)
    script: str = Field(min_length=1, max_length=MAX_SCRIPT_CHARS)
    voice: str = Field(default="", max_length=80)
    background: str = Field(default="sky", max_length=20)
    seconds_per_scene: float | None = Field(default=None, ge=1, le=10)
    # Real footage mode (default ON). mode="background"/"gradient" or
    # footage=false forces the colour-gradient background.
    footage: bool = True
    mode: str = Field(default="footage", max_length=20)
    # User's own Pexels key for free test; used once, never logged/stored.
    pexels_api_key: str = Field(default="", max_length=200)


@app.post("/text-to-video")
def text_to_video(req: TextToVideoRequest):
    cleanup_outputs()
    scenes = split_scenes(req.script)[:MAX_SCENES]
    if not scenes:
        raise HTTPException(400, "Script is empty.")
    work = OUTPUT_DIR / f"work-{uuid.uuid4().hex[:10]}"
    work.mkdir(parents=True, exist_ok=True)
    try:
        audio_path, durations, voice_status = make_voice(scenes, req.voice, work)
        if durations is None:
            durations = [scene_seconds(s, req.seconds_per_scene) for s in scenes]
        total = sum(durations)
        if total > MAX_TOTAL_SECONDS:
            raise HTTPException(400, f"Video too long ({total:.0f}s, max {MAX_TOTAL_SECONDS}s). Shorten the script.")

        # ---- real footage mode (default) with honest gradient fallback
        want_footage = req.footage and req.mode.strip().lower() not in (
            "background", "gradient", "colour", "color", "off", "none")
        footage_status = "disabled: colour background chosen"
        footage_sources = []
        if want_footage:
            api_key = (req.pexels_api_key.strip()
                       or os.environ.get("PEXELS_API_KEY", "").strip())
            pixabay_key = os.environ.get("PIXABAY_API_KEY", "").strip()
            if not api_key and not pixabay_key:
                footage_status = (
                    "no_key: no footage API key — colour background "
                    "used. Pexels new API keys are currently paused; "
                    "get a free Pixabay key (sign up free at "
                    "pixabay.com, key shown at pixabay.com/api/docs) "
                    "and put PIXABAY_API_KEY in Render Environment, or "
                    "paste an existing Pexels key in app Settings.")
            else:
                clips, footage_sources, footage_status = fetch_footage(
                    scenes, req.title, api_key, work,
                    pixabay_key=pixabay_key)
                if clips:
                    out_name = f"jalali-text-video-{uuid.uuid4().hex[:8]}.mp4"
                    out_path = OUTPUT_DIR / out_name
                    try:
                        render_footage_video(clips, scenes, durations,
                                             req.title, audio_path,
                                             out_path, work)
                        return {
                            "ok": True,
                            "file": out_name,
                            "download_url": f"/download/{out_name}",
                            "duration_seconds": round(
                                probe_duration(out_path), 2),
                            "scenes": len(scenes),
                            "voice_status": voice_status,
                            "footage_status": footage_status,
                            "footage_sources": footage_sources,
                        }
                    except Exception:
                        footage_status = (
                            "error: footage render failed — colour "
                            "background used instead")
                        footage_sources = []
                        out_path.unlink(missing_ok=True)

        bg = gradient_bg(req.background)
        light = req.background == "white"
        # Pre-render each scene's caption layer once; animate alpha/offset.
        scene_layers = []
        for scene in scenes:
            layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            draw_caption(layer, scene, size=64, cy_ratio=0.5,
                         fill="#075985" if light else "#ffffff")
            scene_layers.append(layer)
        title_layer = None
        if req.title.strip():
            title_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            draw_caption(title_layer, req.title.strip(), size=46,
                         cy_ratio=0.09, fill="#075985" if light else "#ffffff")

        def frames():
            for idx, dur in enumerate(durations):
                count = max(1, round(dur * FPS))
                for f in range(count):
                    prog = f / count
                    img = bg.copy()
                    # slow drifting soft circles
                    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
                    od = ImageDraw.Draw(overlay)
                    t = sum(durations[:idx]) + prog * dur
                    for i in range(5):
                        cx = (i * 180 + (t * 18 * (i + 1)) % (W + 240)) - 120
                        cy = 140 + i * 245
                        r = 70 + i * 18
                        od.ellipse([cx - r, cy - r, cx + r, cy + r],
                                   fill=(255, 255, 255, 36))
                    img = Image.alpha_composite(img.convert("RGBA"), overlay)
                    alpha = max(0.0, min(1.0, min(prog * 4, (1 - prog) * 4 + 0.25)))
                    layer = scene_layers[idx]
                    if alpha < 1:
                        layer = layer.copy()
                        layer.putalpha(layer.getchannel("A").point(
                            lambda a: int(a * alpha)))
                    img.alpha_composite(layer)
                    if title_layer:
                        img.alpha_composite(title_layer)
                    # progress bar
                    d = ImageDraw.Draw(img)
                    done = (sum(durations[:idx]) + prog * dur) / total
                    d.rounded_rectangle([36, H - 56, W - 36, H - 46], 5,
                                        fill=(255, 255, 255, 90))
                    d.rounded_rectangle([36, H - 56, 36 + (W - 72) * done, H - 46],
                                        5, fill=(255, 255, 255, 235))
                    yield img.convert("RGB")

        out_name = f"jalali-text-video-{uuid.uuid4().hex[:8]}.mp4"
        out_path = OUTPUT_DIR / out_name
        encode_frames(frames(), total, audio_path, out_path)
        return {
            "ok": True,
            "file": out_name,
            "download_url": f"/download/{out_name}",
            "duration_seconds": round(probe_duration(out_path), 2),
            "scenes": len(scenes),
            "voice_status": voice_status,
            "footage_status": footage_status,
            "footage_sources": footage_sources,
        }
    finally:
        shutil.rmtree(work, ignore_errors=True)


def cover_crop(img, width, height, zoom=1.0, pan_x=0.0):
    scale = max(width / img.width, height / img.height) * zoom
    w, h = max(1, round(img.width * scale)), max(1, round(img.height * scale))
    resized = img.resize((w, h), Image.LANCZOS)
    x = int((w - width) / 2 + pan_x * width * 0.09)
    y = int((h - height) / 2)
    x = max(0, min(w - width, x))
    y = max(0, min(h - height, y))
    return resized.crop((x, y, x + width, y + height))


@app.post("/photo-to-video")
def photo_to_video(
    photos: list[UploadFile] = File(...),
    duration: float = Form(3.0),
    motion: str = Form("zoomin"),
    caption: str = Form(""),
    transition: str = Form("fade"),
    aspect: str = Form("9:16"),
    audio: UploadFile | None = File(None),
):
    cleanup_outputs()
    if not photos:
        raise HTTPException(400, "Add at least one photo.")
    if len(photos) > MAX_PHOTOS:
        raise HTTPException(400, f"Too many photos (max {MAX_PHOTOS}).")
    duration = max(1.0, min(8.0, duration))
    total = duration * len(photos)
    if total > MAX_TOTAL_SECONDS:
        raise HTTPException(400, f"Video too long ({total:.0f}s, max {MAX_TOTAL_SECONDS}s).")
    sizes = {"9:16": (720, 1280), "1:1": (960, 960), "16:9": (1280, 720)}
    width, height = sizes.get(aspect, (720, 1280))

    images = []
    for up in photos:
        data = up.file.read(MAX_PHOTO_BYTES + 1)
        if len(data) > MAX_PHOTO_BYTES:
            raise HTTPException(400, f"Photo too big: {up.filename} (max 15 MB each).")
        try:
            img = Image.open(io.BytesIO(data))
            img = ImageOps.exif_transpose(img).convert("RGB")
        except Exception:
            raise HTTPException(400, f"Could not open photo: {up.filename}")
        images.append(img)

    work = OUTPUT_DIR / f"work-{uuid.uuid4().hex[:10]}"
    work.mkdir(parents=True, exist_ok=True)
    try:
        audio_path, audio_status = None, "silent: no audio added"
        if audio is not None and audio.filename:
            data = audio.file.read(MAX_AUDIO_BYTES + 1)
            if len(data) > MAX_AUDIO_BYTES:
                raise HTTPException(400, "Audio file too big (max 25 MB).")
            audio_path = work / "audio-upload"
            audio_path.write_bytes(data)
            audio_status = "audio: uploaded file mixed in"

        caption_layer = None
        if caption.strip():
            caption_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            draw_caption(caption_layer, caption.strip(),
                         size=max(40, width // 13), cy_ratio=0.86)

        def photo_frame(idx, prog):
            if motion == "zoomin":
                return cover_crop(images[idx], width, height, 1.02 + 0.16 * prog)
            if motion == "zoomout":
                return cover_crop(images[idx], width, height, 1.18 - 0.16 * prog)
            if motion == "panleft":
                return cover_crop(images[idx], width, height, 1.14, 0.5 - prog)
            if motion == "panright":
                return cover_crop(images[idx], width, height, 1.14, prog - 0.5)
            return cover_crop(images[idx], width, height, 1.0)

        def frames():
            trans = min(0.6, duration * 0.3)
            for idx in range(len(images)):
                count = max(1, round(duration * FPS))
                for f in range(count):
                    prog = f / count
                    img = photo_frame(idx, prog)
                    local = prog * duration
                    if (transition != "none" and idx < len(images) - 1
                            and local > duration - trans):
                        tp = (local - (duration - trans)) / trans
                        nxt = photo_frame(idx + 1, 0)
                        if transition == "fade":
                            img = Image.blend(img, nxt, tp)
                        elif transition == "slide":
                            canvas = Image.new("RGB", (width, height))
                            canvas.paste(img, (-int(tp * width), 0))
                            canvas.paste(nxt, (width - int(tp * width), 0))
                            img = canvas
                    if caption_layer:
                        img = Image.alpha_composite(
                            img.convert("RGBA"), caption_layer).convert("RGB")
                    yield img

        out_name = f"jalali-photo-video-{uuid.uuid4().hex[:8]}.mp4"
        out_path = OUTPUT_DIR / out_name
        encode_frames(frames(), total, audio_path, out_path,
                      width=width, height=height)
        return {
            "ok": True,
            "file": out_name,
            "download_url": f"/download/{out_name}",
            "duration_seconds": round(probe_duration(out_path), 2),
            "photos": len(images),
            "audio_status": audio_status,
        }
    finally:
        shutil.rmtree(work, ignore_errors=True)


@app.get("/download/{filename}")
def download(filename: str):
    safe = Path(filename).name  # strip any path tricks
    path = OUTPUT_DIR / safe
    if not safe.endswith(".mp4") or not path.is_file():
        raise HTTPException(404, "File not found (it may have expired after 1 hour).")
    return FileResponse(path, media_type="video/mp4", filename=safe)


@app.get("/")
def root():
    return JSONResponse({"ok": True, "service": "jalali-editor-backend",
                         "try": "/health"})
