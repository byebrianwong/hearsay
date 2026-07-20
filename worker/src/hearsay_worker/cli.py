"""hearsay worker CLI (Typer).

    uv run hearsay ingest-channel <channel_url_or_id> [--limit N]
    uv run hearsay ingest-video   <video_url_or_id> [--language ja|yue|cmn]
    uv run hearsay worker            # poll the jobs table every 30s, one job at a time
    uv run hearsay retokenize        # rebuild segment_tokens after tokenizer changes
    uv run hearsay load-seeds        # upsert seeds/channels.yaml into the channels table
"""

from __future__ import annotations

import json
import logging

import typer

app = typer.Typer(
    add_completion=False,
    help="hearsay ingestion worker (ja / yue / cmn).",
    no_args_is_help=True,
)


def _setup_logging(verbose: bool) -> None:
    logging.basicConfig(
        level=logging.DEBUG if verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )


def _echo(summary: dict) -> None:
    typer.echo(json.dumps(summary, ensure_ascii=False, indent=2))


@app.callback()
def _main(verbose: bool = typer.Option(False, "--verbose", "-v", help="Debug logging.")):
    _setup_logging(verbose)


@app.command("ingest-channel")
def ingest_channel(
    channel: str = typer.Argument(..., help="Channel URL, @handle, or UC... id"),
    limit: int | None = typer.Option(None, "--limit", "-n", help="Max videos to index"),
    reindex: bool = typer.Option(
        False, "--reindex", help="Reprocess already-indexed videos (default: skip them)"
    ),
) -> None:
    """Index a curated channel's videos (channel must exist in the channels table)."""
    from . import pipeline

    _echo(pipeline.index_channel(channel, limit=limit, reindex=reindex))


@app.command("ingest-video")
def ingest_video(
    video: str = typer.Argument(..., help="Video URL or 11-char id"),
    language: str | None = typer.Option(
        None, "--language", "-l", help="ja|yue|cmn (needed for a not-yet-known channel)"
    ),
) -> None:
    """Index a single video."""
    from . import pipeline
    from .youtube import extract_video_id

    video_id = extract_video_id(video)
    _echo(pipeline.index_video(video_id, language=language))


@app.command("deepen")
def deepen_cmd(
    word: str = typer.Argument(..., help="Word/phrase to search for"),
    language: str = typer.Argument(..., help="ja|yue|cmn"),
) -> None:
    """Run a deepening search for a word (same as a deepen_word job)."""
    from . import deepen

    _echo(deepen.deepen_word(word, language))


@app.command("worker")
def worker(
    poll_interval: int = typer.Option(30, "--interval", help="Idle poll seconds"),
) -> None:
    """Poll the jobs table and process one job at a time (Ctrl-C to stop)."""
    from .jobs import worker_loop

    try:
        worker_loop(poll_interval=poll_interval)
    except KeyboardInterrupt:
        typer.echo("worker stopped")


@app.command("retokenize")
def retokenize() -> None:
    """Rebuild segment_tokens for every segment (after tokenizer/normalization changes)."""
    from . import pipeline

    _echo(pipeline.retokenize_all())


@app.command("load-seeds")
def load_seeds(
    path: str | None = typer.Option(None, "--path", help="Path to a channels.yaml"),
    allow_placeholders: bool = typer.Option(
        False, "--allow-placeholders", help="Also load the placeholder entries"
    ),
) -> None:
    """Upsert curated channels from seeds/channels.yaml into the channels table."""
    from . import seeds

    _echo(seeds.load_seeds(path, allow_placeholders=allow_placeholders))


if __name__ == "__main__":
    app()
