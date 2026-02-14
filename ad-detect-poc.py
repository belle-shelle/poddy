#!/usr/bin/env python3
"""
Ad Detection PoC using Speaker Diarization
Detects speaker changes and clusters to identify potential ad segments
"""

import sys
import json
import subprocess
from pathlib import Path
from datetime import timedelta

from pyannote.audio import Pipeline


def mp3_to_wav(mp3_path):
    """Convert MP3 to WAV using pydub. Returns path to WAV file."""
    from pydub import AudioSegment
    
    mp3_path = Path(mp3_path)
    wav_path = mp3_path.with_suffix('.wav')
    
    # Skip conversion if WAV already exists
    if wav_path.exists():
        print(f"✅ WAV file already exists: {wav_path}")
        return wav_path
    
    print(f"Converting MP3 → WAV using pydub...")
    try:
        audio = AudioSegment.from_mp3(str(mp3_path))
        # Export as WAV (mono, 16-bit, 16kHz for optimal pyannote processing)
        audio = audio.set_channels(1)  # Convert to mono
        audio = audio.set_frame_rate(16000)  # Resample to 16kHz
        audio.export(str(wav_path), format="wav", bitrate="16k")
        print(f"✅ Converted to: {wav_path}")
        return wav_path
    except Exception as e:
        print(f"❌ Conversion failed: {e}")
        print(f"Falling back to MP3...")
        return mp3_path


def format_time(seconds):
    """Convert seconds to MM:SS format"""
    return str(timedelta(seconds=int(seconds)))[:-3]


def detect_ads_in_file(mp3_path, output_json=None):
    """
    Perform speaker diarization on an audio file.
    Converts MP3 → WAV first for better compatibility.
    """
    import os
    mp3_path = Path(mp3_path)
    if not mp3_path.exists():
        print(f"Error: {mp3_path} not found")
        return None

    # Convert MP3 to WAV
    audio_path = mp3_to_wav(mp3_path)

    print(f"Loading speaker diarization model...")

    # Try online first (will use stored credentials from huggingface-cli login)
    try:
        pipeline = Pipeline.from_pretrained(
            "pyannote/speaker-diarization-3.1",
            use_auth_token=True
        )
    except Exception as e:
        print(f"❌ Failed to load pipeline: {e}")
        print("\n⚠️  Models not found in cache or incomplete.")
        print("\nTo fix this:")
        print("1. Set HF_TOKEN environment variable")
        print("2. Run: python download_models.py")
        print("3. Then run this script again")
        return None

    if pipeline is None:
        print(f"❌ Pipeline failed to load (returned None)")
        print("\n⚠️  Models not found in cache or incomplete.")
        print("\nTo fix this:")
        print("1. Set HF_TOKEN environment variable")
        print("2. Run: python download_models.py")
        print("3. Then run this script again")
        return None

    print(f"✅ Model loaded successfully")
    print(f"Processing {audio_path.name}...")
    diarization = pipeline(str(audio_path))

    # Collect segments
    segments = []
    prev_speaker = None
    prev_end = 0

    for turn, _, speaker in diarization.itertracks(yield_label=True):
        segment = {
            "start": turn.start,
            "end": turn.end,
            "duration": turn.end - turn.start,
            "speaker": speaker,
            "start_fmt": format_time(turn.start),
            "end_fmt": format_time(turn.end),
        }
        segments.append(segment)

        # Detect speaker change
        if prev_speaker and prev_speaker != speaker:
            gap = turn.start - prev_end
            print(f"\n[SPEAKER CHANGE] {format_time(prev_end)} → {format_time(turn.start)}")
            print(f"  From: {prev_speaker} → To: {speaker} (gap: {gap:.2f}s)")

        prev_speaker = speaker
        prev_end = turn.end

    # Analyze for ad patterns
    print("\n" + "=" * 60)
    print("ANALYSIS: Potential Ad Segments")
    print("=" * 60)

    speaker_groups = {}
    for seg in segments:
        speaker = seg["speaker"]
        if speaker not in speaker_groups:
            speaker_groups[speaker] = []
        speaker_groups[speaker].append(seg)

    print(f"\nTotal speakers detected: {len(speaker_groups)}")
    for speaker, segs in speaker_groups.items():
        total_duration = sum(s["duration"] for s in segs)
        avg_segment = total_duration / len(segs)
        print(f"  {speaker}: {len(segs)} segments, {total_duration:.1f}s total, {avg_segment:.1f}s avg")

    # Flag short segments (likely ads/jingles)
    short_segments = [s for s in segments if s["duration"] < 20]
    if short_segments:
        print(f"\n⚠️  Short segments (<20s, potential ads/jingles):")
        for seg in short_segments:
            print(f"  {seg['start_fmt']}-{seg['end_fmt']}: Speaker {seg['speaker']} ({seg['duration']:.1f}s)")

    # Save JSON
    if output_json:
        with open(output_json, "w") as f:
            json.dump(segments, f, indent=2)
        print(f"\n✅ Detailed output saved to: {output_json}")

    return segments


if __name__ == "__main__":
    # PoC: Process NO_SUCH_THING episode
    podcast_dir = Path.home() / "Music" / "podcasts" / "NO_SUCH_THING"
    mp3_file = list(podcast_dir.glob("*.mp3"))[0]
    output_file = podcast_dir / "speaker_diarization.json"

    print(f"🎙️ Ad Detection PoC\n")
    detect_ads_in_file(mp3_file, output_json=output_file)
    print(f"\n✨ Done!")
