"""YouTube metadata + discovery.

Per-video metadata (title, duration, channel) comes from the YouTube Data API
``videos.list`` (1 quota unit). Channel enumeration and deepening search use **yt-dlp**,
which consumes no Data API quota (HANDOFF sections 9.1 and 10.1 — do not use the Data API
``search.list``). All imports are lazy so this module imports without env or network.
"""

from __future__ import annotations

import re

_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_ISO8601_DURATION_RE = re.compile(
    r"P(?:(?P<days>\d+)D)?T?(?:(?P<hours>\d+)H)?(?:(?P<minutes>\d+)M)?(?:(?P<seconds>\d+)S)?"
)

MAX_VIDEO_SECONDS = 3 * 60 * 60  # skip videos longer than 3 hours (section 9.1)


def extract_video_id(url_or_id: str) -> str:
    s = url_or_id.strip()
    if _VIDEO_ID_RE.match(s):
        return s
    # youtu.be/<id>, watch?v=<id>, /shorts/<id>, /embed/<id>
    m = re.search(r"(?:v=|/shorts/|/embed/|youtu\.be/)([A-Za-z0-9_-]{11})", s)
    if m:
        return m.group(1)
    raise ValueError(f"Could not extract a video id from {url_or_id!r}")


def parse_iso8601_duration(value: str) -> int:
    m = _ISO8601_DURATION_RE.fullmatch(value or "")
    if not m:
        return 0
    days = int(m.group("days") or 0)
    hours = int(m.group("hours") or 0)
    minutes = int(m.group("minutes") or 0)
    seconds = int(m.group("seconds") or 0)
    return ((days * 24 + hours) * 60 + minutes) * 60 + seconds


def fetch_video_metadata(video_id: str) -> dict:
    """Return {yt_video_id, title, duration_s, yt_channel_id, channel_title} via Data API."""
    import httpx

    from .config import require_youtube_api_key

    resp = httpx.get(
        "https://www.googleapis.com/youtube/v3/videos",
        params={
            "part": "snippet,contentDetails",
            "id": video_id,
            "key": require_youtube_api_key(),
        },
        timeout=20.0,
    )
    resp.raise_for_status()
    items = resp.json().get("items", [])
    if not items:
        raise ValueError(f"Video {video_id!r} not found (private/deleted?)")
    item = items[0]
    snippet = item.get("snippet", {})
    content = item.get("contentDetails", {})
    return {
        "yt_video_id": video_id,
        "title": snippet.get("title"),
        "duration_s": parse_iso8601_duration(content.get("duration", "")),
        "yt_channel_id": snippet.get("channelId"),
        "channel_title": snippet.get("channelTitle"),
    }


def _ydl(opts: dict | None = None):
    from yt_dlp import YoutubeDL

    base = {"quiet": True, "no_warnings": True, "skip_download": True}
    if opts:
        base.update(opts)
    return YoutubeDL(base)


def list_channel_videos(channel_url_or_id: str, limit: int | None = None) -> dict:
    """Resolve a channel and list its upload video ids (flat, no Data API quota).

    Returns {yt_channel_id, channel_title, video_ids}.
    """
    url = channel_url_or_id.strip()
    if re.fullmatch(r"UC[A-Za-z0-9_-]{22}", url):
        url = f"https://www.youtube.com/channel/{url}"
    elif not url.startswith("http"):
        # A bare @handle or custom name.
        handle = url if url.startswith("@") else f"@{url}"
        url = f"https://www.youtube.com/{handle}"

    opts = {"extract_flat": "in_playlist"}
    if limit:
        opts["playlistend"] = int(limit)
    with _ydl(opts) as ydl:
        info = ydl.extract_info(url, download=False)

    entries = info.get("entries") or []
    # A channel page can nest tabs (Videos/Shorts/...); flatten one level if needed.
    if entries and entries[0].get("_type") == "playlist":
        flat = []
        for tab in entries:
            flat.extend(tab.get("entries") or [])
        entries = flat

    video_ids: list[str] = []
    for e in entries:
        vid = e.get("id")
        if vid and _VIDEO_ID_RE.match(vid):
            video_ids.append(vid)
        if limit and len(video_ids) >= limit:
            break

    return {
        "yt_channel_id": info.get("channel_id") or info.get("uploader_id") or url,
        "channel_title": info.get("channel") or info.get("uploader") or info.get("title"),
        "video_ids": video_ids,
    }


def search_video_ids(word: str, n: int = 20) -> list[dict]:
    """`yt-dlp ytsearch<n>:<word>` (section 10.1). Returns [{id, title, duration}]."""
    with _ydl({"extract_flat": True}) as ydl:
        info = ydl.extract_info(f"ytsearch{n}:{word}", download=False)
    out = []
    for e in info.get("entries") or []:
        vid = e.get("id")
        if vid and _VIDEO_ID_RE.match(vid):
            out.append(
                {
                    "id": vid,
                    "title": e.get("title"),
                    "duration": e.get("duration"),  # seconds or None
                }
            )
    return out
