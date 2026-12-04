# אוזן קשבת

A local tool for listening through long Hebrew recordings from a kindergarten day. It transcribes them on your own
computer, flags moments worth hearing (yelling, crying, loud bangs, harsh words, safety concerns, your child's name,
words you choose), and gives you a timeline to scroll, listen and mark what you checked.

Nothing leaves the computer: no cloud, no paid API. The flags are pointers for you to listen to, never conclusions.

## What you need

- Node.js 20+
- `ffmpeg` and `whisper-cli` (whisper.cpp), e.g. `brew install ffmpeg whisper-cpp`
- The ivrit.ai Hebrew Whisper turbo model in ggml format, saved as `models/ggml-ivrit-turbo.bin`
  (see https://huggingface.co/ivrit-ai)

## Use

1. Put the audio files in `recordings/`.
2. `node scripts/prepare.mjs` makes a playable copy and a loudness track for each one.
3. `node scripts/transcribe.mjs` transcribes in 10-minute pieces; results show up in the app as they arrive.
4. `npm --prefix app install` once, then `npm --prefix app run dev` and open http://localhost:5178.

Other scripts:

- `node scripts/analyze.mjs [id]` rebuilds the flags (also runs after each transcribed piece).
- `node scripts/merge.mjs join "<name>" rec001 rec002` joins recordings into one day; `split <id>` undoes it.
- `node scripts/export.mjs` makes a zip to share: the app, recordings and marks, opened by double-clicking an HTML file.
- `scripts/REVIEW.md` holds the rules Claude follows when it reads a transcript and adds its own flags
  (`data/<id>/claude_flags.json`).

`recordings/`, `data/`, `exports/` and `models/` are not in git: they hold private audio and what was made from it.
