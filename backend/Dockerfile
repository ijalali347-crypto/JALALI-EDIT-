# Jalali Editor backend — Docker-ready for Hugging Face Spaces / Render later.
# Free test now: run locally, no paid server, no API keys required.
FROM python:3.12-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .

# Hugging Face Spaces expects port 7860; Render sets $PORT. Default 7860.
ENV PORT=7860 OUTPUT_DIR=/tmp/jalali-outputs
EXPOSE 7860
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT}"]
