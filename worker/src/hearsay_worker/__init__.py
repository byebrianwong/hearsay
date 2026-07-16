"""hearsay ingestion worker.

Fetches YouTube captions / runs ASR, segments and tokenizes transcripts for
Japanese (ja), Cantonese (yue) and Mandarin (cmn), and indexes the result into
Supabase. See docs/HANDOFF.md sections 5-10 for the full contract.
"""

__version__ = "0.1.0"
