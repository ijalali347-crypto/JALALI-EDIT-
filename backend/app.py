"""Jalali Editor backend — free-test real backend (no paid server, no API keys required).

FastAPI + Pillow frame rendering + ffmpeg encoding.
- GET  /health
- POST /text-to-video   JSON {title, script, voice?, background?, seconds_per_scene?}
- POST /photo-to-video  multipart photos[] + duration/motion/caption/transition/aspect (+ optional audio)
- GET  /download/{file}

Voice: edge-tts if installed and internet works; otherwise the video is
rendered with a silent audio track and voice_status says so clearly.

Optional env vars GEMINI_API_KEY / OPENAI_API_KEY / PEXELS_API_KEY are read
if present. They are NOT required and NOT used yet — script/footage
enhancement is a clearly marked stub for a later paid deployment.
No secrets live in this code; keys only ever come from the environment.
"""
import asyncio
import io
import os
import re
import shutil
import subprocess
import time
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

# Optional enhancement keys (stub only — never required, never logged).
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "")
PEXELS_API_KEY = os.environ.get("PEXELS_API_KEY", "")

BACKGROUNDS = {
    "sky": ("#7dd3fc", "#0284c7", "#075985"),
    "sunset": ("#fda4af", "#f97316", "#7c2d12"),
    "ocean": ("#67e8f9", "#0891b2", "#164e63"),
    "night": ("#1e293b", "#0f172a", "#020617"),
    "white": ("#ffffff", "#f0f9ff", "#e0f2fe"),
    "black": ("#27272a", "#09090b", "#000000"),
}
DEFAULT_VOICE = "en-US-AriaNeural"

app = FastAPI(title="Jalali Editor Backend", version="6.0.0")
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
        "version": "6.0.0",
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "edge_tts_installed": voice_ready,
        "keys_present": {  # booleans only — never the values
            "gemini": bool(GEMINI_API_KEY),
            "openai": bool(OPENAI_API_KEY),
            "pexels": bool(PEXELS_API_KEY),
        },
        "enhancement": "stub: optional keys are read but not used yet",
    }


class TextToVideoRequest(BaseModel):
    title: str = Field(default="", max_length=120)
    script: str = Field(min_length=1, max_length=MAX_SCRIPT_CHARS)
    voice: str = Field(default="", max_length=80)
    background: str = Field(default="sky", max_length=20)
    seconds_per_scene: float | None = Field(default=None, ge=1, le=10)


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
