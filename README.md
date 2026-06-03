# Free Social Media Downloader

A small self-hosted web app for downloading publicly accessible social media videos and thumbnails. It uses [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) locally, so there is no paid API key and no cloud account required.

Supported platforms depend on your installed `yt-dlp` version. Commonly supported sites include YouTube, TikTok, Instagram, X/Twitter, Facebook, Vimeo, Reddit, and many others.

## Important Use Rules

Use this project only for content you own, content you are licensed to download, or content where downloading is permitted by the right holder and the platform rules. This project does not bypass DRM, private content controls, logins, or paywalls.

## Features

- Browser UI for pasting a social media URL
- Download public videos in the best available MP4-compatible format
- Download a thumbnail or cover image when available
- Real-time task progress polling
- Local file serving for completed downloads
- No database required
- No third-party tracking

## Requirements

- Node.js 20 or newer
- Python 3
- `yt-dlp`
- `ffmpeg` is recommended for best format merging

Install `yt-dlp`:

```bash
python3 -m pip install -U yt-dlp
```

Install `ffmpeg` on macOS:

```bash
brew install ffmpeg
```

## Run Locally

```bash
npm start
```

Then open:

```text
http://localhost:3000
```

Optional environment variables:

```bash
PORT=3000
DOWNLOAD_DIR=downloads
YTDLP_BIN=yt-dlp
```

## Run With Docker

```bash
docker build -t free-social-media-downloader .
docker run --rm -p 3000:3000 -v "$PWD/downloads:/app/downloads" free-social-media-downloader
```

## API

### Health

```http
GET /api/health
```

### Read Metadata

```http
POST /api/metadata
Content-Type: application/json

{ "url": "https://www.youtube.com/watch?v=..." }
```

### Start Download

```http
POST /api/download
Content-Type: application/json

{ "url": "https://www.tiktok.com/...", "kind": "video" }
```

`kind` can be:

- `video`: download the best MP4-compatible video available
- `thumbnail`: download the thumbnail or cover image when available

### Poll Task

```http
GET /api/tasks/:id
```

When a task is complete, the response includes `fileUrl`.

## GitHub Publishing

After reviewing the files:

```bash
git add .
git commit -m "Initial social media downloader project"
git branch -M main
git remote add origin https://github.com/YOUR_NAME/free-social-media-downloader.git
git push -u origin main
```

## Notes

Some platforms change frequently. If a URL stops working, update `yt-dlp` first:

```bash
python3 -m pip install -U yt-dlp
```
