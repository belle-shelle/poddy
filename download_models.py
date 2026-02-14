#!/usr/bin/env python3
"""
Helper script to download all required pyannote models with authentication.
Run this once to cache the models locally.
"""

import os
from pyannote.audio import Pipeline

# Get HF token from environment
hf_token = os.getenv("HF_TOKEN")

if not hf_token:
    print("❌ HF_TOKEN environment variable not set!")
    print("\nPlease:")
    print("1. Visit https://hf.co/settings/tokens")
    print("2. Create a token with 'read' permissions")
    print("3. Accept the model terms at:")
    print("   - https://hf.co/pyannote/speaker-diarization")
    print("   - https://hf.co/pyannote/segmentation")
    print("   - https://hf.co/speechbrain/spkrec-ecapa-voxceleb")
    print("4. Set the token: export HF_TOKEN=your_token_here")
    print("5. Run this script again")
    exit(1)

print("🔐 Authenticating with Hugging Face...")
print("📥 Downloading speaker diarization pipeline and dependencies...")
print("   This will download ~1.5GB of models (first time only)")

try:
    pipeline = Pipeline.from_pretrained(
        "pyannote/speaker-diarization-3.1",
        use_auth_token=hf_token
    )
    print("\n✅ All models downloaded successfully!")
    print("✅ Models are cached and ready to use offline")
    print("\nYou can now run: python ad-detect-poc.py")
except Exception as e:
    print(f"\n❌ Download failed: {e}")
    print("\nMake sure you've accepted the model licenses:")
    print("   - https://hf.co/pyannote/speaker-diarization-3.1")
    print("   - https://hf.co/pyannote/segmentation-3.0")
    print("   - https://hf.co/pyannote/wespeaker-voxceleb-resnet34-LM")
    exit(1)
