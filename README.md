<div align="center">

<img src="docs/assets/logo.svg" width="112" height="112" alt="אוזן קשבת logo">

# אוזן קשבת

### Ozen Kashevet · *a listening ear*

**Hours of kindergarten audio, reduced to the moments worth hearing.**<br>
Local Hebrew transcription, smart pointers and a timeline built for careful listening.

<br>

![Runs locally](https://img.shields.io/badge/runs-100%25%20local-18a058?style=flat-square)
![Hebrew first](https://img.shields.io/badge/UI-Hebrew%20%C2%B7%20RTL-5b5bd6?style=flat-square)
![macOS](https://img.shields.io/badge/macOS-Apple%20Silicon-1a1d29?style=flat-square&logo=apple&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4?style=flat-square)
![React 19](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-a35cf0?style=flat-square&logo=vite&logoColor=white)
![whisper.cpp](https://img.shields.io/badge/whisper.cpp-ivrit.ai-6d6af5?style=flat-square)

[Features](#what-it-does) · [How it works](#how-it-works) · [Setup](#setup) · [Using the app](#using-the-app) · [Privacy](#privacy)

<br>

<img src="docs/assets/screenshot-main.png" alt="The recording view: whole-day timeline with flags, 90-second close-up, player, flags to check and a following transcript" width="100%">

<sub>The recording view, shown with an invented demo day. No real recordings appear in this README.</sub>

</div>

<br>

> **מקשיבים בשבילכם, אתם מחליטים.** We listen for you, you decide.

A day at kindergarten can be 8 hours of audio, and nobody can listen to all of it. **אוזן קשבת** transcribes the
recordings on your own computer, points you at the moments worth hearing, and gives you a timeline to scroll, listen
and keep track of what you already checked.

<table>
<tr>
<td width="33%" valign="top">

### 🔒 Local and free
Transcription runs on your own Mac or Windows PC with an open Hebrew model. No cloud, no paid API, no account. The recordings never
leave the computer.

</td>
<td width="33%" valign="top">

### 🎧 Pointers, not verdicts
Every flag says *"listen to this yourself"*. The transcript comes from distant, noisy audio and is often wrong, so
the app never draws conclusions.

</td>
<td width="33%" valign="top">

### 🇮🇱 Hebrew first
The interface is Hebrew and right-to-left, with a light theme by default and a dark one.

</td>
</tr>
</table>

---

<details>
<summary><b>Contents</b></summary>

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Setup](#setup)
- [Processing recordings](#processing-recordings)
- [Using the app](#using-the-app)
- [What gets flagged](#what-gets-flagged)
- [Claude's transcript review](#claudes-transcript-review)
- [Joining recordings into a day](#joining-recordings-into-a-day)
- [Sharing a copy with someone](#sharing-a-copy-with-someone)
- [Where things are stored](#where-things-are-stored)
- [Project layout](#project-layout)
- [Privacy](#privacy)
- [Limits](#limits)
- [Troubleshooting](#troubleshooting)

</details>

## What it does

**Finds moments to listen to**

- Loud bangs, shouting and sustained noise, from the loudness of the audio.
- Crying, yelling, laughter, music and other sounds the transcription model hears.
- Harsh words and sharp scolding.
- Possible safety concerns, such as talk about secrets or "don't tell your parents". Even a weak hint is flagged,
  because missing one costs far more than a false alarm.
- Your child's name and nicknames, and any words you choose to watch for.
- Speech that is loud but too unclear to transcribe, and long silences.

**Helps you get through it**

- A timeline of the whole recording with every flag on it, plus a 90-second close-up that scrolls as it plays.
- Clicking a flag plays just that moment (3 seconds before to 2 seconds after) and stops.
- A transcript that follows playback, with search. Names and watched words are highlighted.
- Mark each flag **✓ נבדק** (checked), **🚩 חשוד** (suspicious, come back later) or **דחייה** (dismiss).
- Save your own moments with a note, and tag them **חשוב** (important), **לבדוק שוב** (check again) or **תקין** (fine).
- See how much is left: the percent of flags still to check, and a green strip showing which parts you already
  heard.
- Pick up where you stopped last time.
- **⭐ הסימונים שלי** (my marks): everything you marked, across all recordings, on one page.
- Right-click the timeline to mark a flag, save a moment, or export a short audio clip to send to someone.
- Join several recordings of the same day into one.
- Export everything as one zip that someone else can open by double-clicking, with no install.

<table>
<tr>
<td width="50%"><img src="docs/assets/screenshot-danger.png" alt="A safety-concern flag open in the recording view"><p align="center"><sub>A flag's card: what to listen for, and when</sub></p></td>
<td width="50%"><img src="docs/assets/screenshot-marks.png" alt="My marks: everything you saved across all recordings"><p align="center"><sub>⭐ My marks, across every recording</sub></p></td>
</tr>
</table>

---

## How it works

```
recordings/REC001.WAV
        │
        ▼  scripts/prepare.mjs
data/rec001/audio.m4a       playable copy
data/rec001/levels.json     loudness, 10 values per second
        │
        ▼  scripts/transcribe.mjs     (10-minute pieces, cleaned audio, whisper.cpp + ivrit.ai model)
data/rec001/parts/NNN.json
        │
        ▼  scripts/analyze.mjs        (runs after every piece)
data/rec001/analysis.json   transcript lines + flags
data/rec001/chunks/NN.txt   transcript in 20-minute pieces for Claude to read
        │
        ▼  Claude reads the chunks (scripts/REVIEW.md) and writes
data/rec001/claude_flags.json   → merged into analysis.json by analyze.mjs
        │
        ▼  app/ (Vite + React)
http://localhost:5178        timeline, flags, transcript, your marks → data/rec001/state.json
```

**Transcription.** Each 10-minute piece is cleaned before it is transcribed: rumble and hiss are cut and quiet,
distant voices are lifted
(`highpass=f=120, lowpass=f=7000, afftdn, dynaudnorm`). Then
[whisper.cpp](https://github.com/ggml-org/whisper.cpp) runs the
[ivrit.ai Hebrew Whisper turbo model](https://huggingface.co/ivrit-ai/whisper-large-v3-turbo-ggml). Pieces are saved
as they finish, so the app fills in while the rest is still running, and a stopped run resumes where it left off.
On an Apple Silicon Mac, a 10-minute piece takes about 1.5 minutes. On Windows the speed depends on the PC.

**Cleaning up the transcript.** Whisper invents text over silence and noise. On this audio that is mostly parliament
phrases ("אדוני היושב-ראש"), "תודה רבה", subtitle credits, and one word repeated over and over.
`analyze.mjs` drops lines matching known invented phrases, text over near-silent audio (below -55 dBFS), a single
word repeated 4 or more times, and a character repeated 6 or more times. A voice-activity detector was tried and
dropped, because it threw away distant speech.

**Stable flags.** Each flag's id is its type plus its start time (`bang-1054`). Your checks therefore survive when the
analysis is rebuilt as more transcript arrives.

---

## Setup

> [!TIP]
> **Quick start.** Once the tools below are installed: put audio in `recordings/`, run `node scripts/prepare.mjs`,
> start `node scripts/transcribe.mjs` in the background, then `npm --prefix app run dev` and open
> http://localhost:5178.

It runs on **macOS** (Apple Silicon recommended) and **Windows 10 or 11**. Pick your system:

<details open>
<summary><b>🍎 macOS</b></summary>

| What | How |
|---|---|
| Node.js 20 or newer | `brew install node` |
| ffmpeg | `brew install ffmpeg` |
| whisper.cpp (`whisper-cli`) | `brew install whisper-cpp` |
| The Hebrew model (1.6 GB) | see below |

Download the model into `models/` under the name the scripts expect:

```bash
mkdir -p models
```

```bash
curl -L -o models/ggml-ivrit-turbo.bin https://huggingface.co/ivrit-ai/whisper-large-v3-turbo-ggml/resolve/main/ggml-model.bin
```

</details>

<details>
<summary><b>🪟 Windows</b></summary>

Run these in **PowerShell**, in the project folder.

| What | How |
|---|---|
| Node.js 20 or newer | The Windows installer (`.msi`) from [nodejs.org](https://nodejs.org/en/download) |
| ffmpeg (with `ffprobe`) | `winget install ffmpeg` ([gyan.dev builds](https://www.gyan.dev/ffmpeg/builds/), linked from [ffmpeg.org](https://ffmpeg.org/download.html)) |
| whisper.cpp (`whisper-cli.exe`) | A Windows zip from the [whisper.cpp releases](https://github.com/ggml-org/whisper.cpp/releases): `whisper-bin-x64.zip`, or a `cuda` build if the PC has an NVIDIA graphics card |
| The Hebrew model (1.6 GB) | see below |

Unzip whisper.cpp anywhere, then tell the scripts where `whisper-cli.exe` is (skip this if its folder is on your
`PATH`):

```powershell
setx WHISPER_CLI "C:\path\to\whisper-cli.exe"
```

Open a new PowerShell window so the setting applies, and check that the tools answer:

```powershell
node -v; ffmpeg -version; & $env:WHISPER_CLI --help
```

Download the model. Use `curl.exe`, not `curl`, because in Windows PowerShell `curl` is a different command:

```powershell
mkdir models
```

```powershell
curl.exe -L -o models/ggml-ivrit-turbo.bin https://huggingface.co/ivrit-ai/whisper-large-v3-turbo-ggml/resolve/main/ggml-model.bin
```

</details>

Install the app's packages once:

```bash
npm --prefix app install
```

---

## Processing recordings

1. Put the audio files (`.wav`, `.mp3`, `.m4a`, `.flac`, `.ogg`) in `recordings/`. Each file becomes a recording
   named after the file, such as `REC001.WAV` → `rec001`.

2. Prepare them, which takes a minute or two per file:

   ```bash
   node scripts/prepare.mjs
   ```

   The app can open them now, with loudness flags only.

3. Transcribe. This takes a while, so run it in the background and leave it.

   **macOS:**

   ```bash
   nohup node scripts/transcribe.mjs >> data/transcribe.log 2>&1 &
   ```

   Follow progress with `tail -f data/transcribe.log`.

   **Windows:** open a second PowerShell window in the project folder, run this and leave the window open:

   ```powershell
   node scripts/transcribe.mjs
   ```

   On either system you can also watch the badge next to each recording in the app:
   לא התחיל (not started), מתמלל 40% (transcribing), נעצר ב־40% (stopped), תומלל (done). Run the same command
   again to resume a stopped recording. `node scripts/transcribe.mjs rec003` transcribes one recording.

4. Start the app and open http://localhost:5178:

   ```bash
   npm --prefix app run dev
   ```

5. Optionally, ask Claude to review the finished transcripts (see [below](#claudes-transcript-review)).

---

## Using the app

### Screen

- **Sidebar:** your recordings, each with its transcription status, how many flags are left by priority
  (red: listen first, orange: worth listening, blue: if you have time), suspicious marks and percent heard. Below them:
  - **⭐ הסימונים שלי** (my marks)
  - **📅 חיבור הקלטות ליום** (join recordings into a day)
  - your child's names and the watched words
  - the light and dark theme switch
- **Timeline:** the whole recording.
  - Coloured marks on top are flags (green once checked, pink if suspicious, grey if dismissed).
  - Pins are your saved moments, in the colour of their tag.
  - The green strip at the bottom shows what you already heard.
  - Click or drag to jump.
- **Close-up:** 90 seconds around the playhead. Click a coloured flag area to open its card.
- **Player:** play/pause, ±10 s, previous/next flag, speed (1×–2×), volume boost (up to 4×, with a limiter), save a
  moment.
- **רגעים לבדיקה** (flags to check), with these tabs:
  - **לבדיקה** (to check)
  - **חשודים** (suspicious)
  - **נבדקו** (checked)
  - **שמורים** (your saved moments)
  
  Type chips filter the list. The header shows the percent still to check.
- **תמלול** (transcript): follows playback. Click a line to jump there. You can search, and hide sound-only lines.

### Keyboard

| Key | Action |
|---|---|
| Space | Play / pause |
| ← / → | Back / forward 10 s (Shift: 30 s) |
| N / P | Next / previous flag still to check |
| R | Mark the current flag as checked |
| S | Mark the current flag as suspicious |
| M | Save a moment here (the note field opens) |

### Right-click on the timeline

- **On a flag:** play it and show its card, ✓ checked, 🚩 suspicious, dismiss, or put it back to check.
- **Anywhere:** save a moment here.
- **Export a clip:** the flagged part (with 5 s on each side), one minute, or five minutes around the point. You get a
  small `.m4a` named by recording and time, such as `REC003_0-43-20_0-44-20.m4a`. One minute is about 0.5 MB.

### Your child's name and watched words

In the sidebar, **הילד/ה שלי** (my child) holds names and nicknames, and **מילים למעקב** (watched words) holds
anything else you want flagged. Saving either one re-runs the analysis, so new flags appear in every recording.
Matching is whole-word, and allows common Hebrew prefixes (ו, ה, ב, ל, ש, כ, מ). The model often mishears names, so
add the variants the staff actually use.

### Recording date and time

The files carry no date. Click **הגדרת תאריך ושעת התחלה** (set date and start time) under a recording's title. Times
then show as clock times (10:42:05) instead of the position in the file (1:57:00).

---

## What gets flagged

| Type | Label in the app | Where it comes from |
|---|---|---|
| `danger` | 🚩 חשש לבטיחות (safety concern) | Secret / "don't tell" / "between us" phrases, and Claude's review (isolation, body talk outside normal care, gifts tied to keeping quiet, threats) |
| `harsh` | ⚠️ מילים קשות (harsh words) | Claude's review: threats, insults, "shut up", sharp scolding, children hurting each other with no adult response |
| `yelling` | 📢 רעש / צעקות (noise / yelling) | 2 s averaging above -14 dBFS; sound tags such as "(צעקות)"; Claude's review |
| `crying` | 😢 בכי (crying) | Sound tags such as "(בכי)"; Claude's review ("why are you crying", "I want mommy") |
| `bang` | 💥 חבטה חזקה (loud bang) | A sample at -8 dBFS or louder that jumps 18 dB above the previous 2 seconds |
| `name` | 🧒 הילד/ה שלך (your child) | Your child's names, and likely mishearings Claude spots |
| `custom` | 🔎 מילים שבחרת (your words) | Your watched words |
| `sound` | 🔊 קולות אחרים (other sounds) | Other sound tags: laughter, music, singing |
| `unclear` | ❔ דיבור לא ברור (unclear speech) | Loud speech (above -35 dBFS) transcribed with under 50% confidence |
| `silence` | 🤫 שקט ממושך (long silence) | 10 minutes or more where 90% of the audio is below -55 dBFS |

Each flag has a priority: **להאזין קודם** (listen first: high), **כדאי להאזין** (worth listening: medium) or
**אם יש זמן** (if you have time: low).

---

## Claude's transcript review

Keyword rules miss most of what matters, so a model reads the transcript the way a person would. This project uses
Claude in a Claude Code session, with no API key and no extra cost.

1. When a recording finishes transcribing, its transcript is in `data/<id>/chunks/00.txt`, `01.txt`, …: 20 minutes
   each, one line per segment, as `[h:mm:ss] (confidence%) text`.
2. Ask Claude to review it, following [`scripts/REVIEW.md`](scripts/REVIEW.md). That file says what to flag, how
   severe each kind is, what not to flag (ordinary kindergarten life, invented text), and the output format.
3. Claude writes `data/<id>/claude_flags.json` and runs `node scripts/analyze.mjs <id>`, which merges the flags into
   the app. Until then, the recording shows **ממתין לקריאה של Claude** (waiting for Claude's reading).

Review flags read like *"An adult asks why a child is crying; listen to the tone"*: what to listen for, never a
judgement.

---

## Joining recordings into a day

Recorders often split a day into files. Some stop at exactly 5:00:00, so the next file is the same day. To listen to
a day as one recording:

1. Click **📅 חיבור הקלטות ליום** (join recordings into a day) in the sidebar.
2. Pick the recordings, in order, and give the day a name.
3. Click **חיבור** (join).

The audio plays back to back, and the transcript, flags, checks, saved moments and heard parts all move to the new
times. A dashed line on the timeline marks where each original starts. The originals stay on disk and are hidden
from the list.

**פירוק** (split), under the day's title, turns it back into separate recordings and keeps everything you marked in
the meantime. Only fully transcribed recordings can be joined.

From the command line:

```bash
node scripts/merge.mjs join "יום ראשון 1.12" rec001 rec002
```

```bash
node scripts/merge.mjs split day-rec001-rec002
```

---

## Sharing a copy with someone

To give someone else everything, including recordings, transcripts, flags and your marks, so they can listen and
filter on their own:

```bash
node scripts/export.mjs
```

This makes `exports/ozen-kashevet-<date>.zip`, about the size of the audio (around 430 MB for 21 hours). They:

1. Unzip it.
2. Double-click **פתחו אותי.html**. Chrome works best.
3. Start listening.

They need no install, no internet and no server; a `קראו אותי.txt` inside explains the same steps in Hebrew.

**One file instead of a zip.** For people who aren't technical:

```bash
node scripts/export.mjs --single
```

This makes `exports/ozen-kashevet-<date>.html`, with the app, the analysis and the audio all inside, about a third
bigger than the audio. They download that one file and double-click it. It can take up to a minute to open. The
Google Drive watcher (`scripts/drive-sync.mjs`) writes each day's results this way, as `אוזן קשבת - <day>.html` next to
a `קראו אותי - איך פותחים.txt` with step-by-step Hebrew instructions.

**How it works.** The app is built as plain files, with `vite build --mode copy`. Everything it would ask the server
for comes from `data/data.js`. Whatever they mark is saved in their own browser (localStorage) and doesn't come back
to you. Volume boost, joining days and clip export need the original computer, so they are hidden in the copy.

The file is too big for email. Use WhatsApp (documents up to 2 GB), Google Drive or WeTransfer.

---

## Where things are stored

```
recordings/                 your original audio files                     (not in git)
models/                     the Whisper model                             (not in git)
exports/                    shareable zips                                (not in git)
data/                                                                     (not in git)
  index.json                the recording list with counts, rebuilt by the scripts
  settings.json             { childNames, customWords }
  transcribe.log
  <id>/
    meta.json               name, duration, recordedAt; sources (joined day); mergedInto (joined original)
    audio.m4a               playable audio
    levels.json             { perSecond: 10, db: [...] }
    transcribe-status.json  { state, done, total, updatedAt }
    parts/NNN.json          whisper output per 10-minute piece, with its offset
    chunks/NN.txt           transcript in 20-minute pieces, for Claude
    claude_flags.json       Claude's review flags
    analysis.json           { segments, flags, analyzedUntil, transcribed, claudeReviewed }
    state.json              your marks: { reviews, moments, heard, lastPosition }
```

While the app runs, it reads and writes these through a few routes in `app/vite.config.ts`:

| Route | Purpose |
|---|---|
| `GET/PUT /api/state/:id` | Your checks, saved moments, heard parts and last position. |
| `PUT /api/meta/:id` | The recording's start date and time. |
| `GET/PUT /api/settings` | Names and watched words. Saving re-runs the analysis. |
| `GET /api/marks` | Your marks from all recordings. |
| `POST /api/merge` | Join or split recordings. |
| `GET /api/clip` | Export a clip, up to 10 minutes. |

The recording files themselves are read from disk on each request, so recordings added or joined while the app runs
show up without a restart.

---

## Project layout

```
app/                         the web app (Vite 6, React 19, TypeScript)
  vite.config.ts             dev server + the local API above; `--mode copy` build for the shared copy
  src/
    App.tsx                  routing (#/rec001, #/rec001?t=476, #/marks), loading, settings
    lib.ts                   labels, time formatting, your marks (useRecordingState), canvas helpers
    usePlayer.ts             audio element, single-moment playback, volume boost (Web Audio)
    offline.ts               the shared copy: answers the app's requests from data/data.js and localStorage
    types.ts
    styles.css               light and dark themes, RTL layout
    components/
      RecordingView.tsx      one recording: header, player, timelines, flags, transcript, listening tracker
      Overview.tsx           whole-recording timeline (canvas)
      Detail.tsx             90-second close-up (canvas)
      Transport.tsx          player controls
      FlagsPanel.tsx         flags to check / suspicious / checked / saved moments
      TranscriptPanel.tsx    following transcript with search and highlights
      TimelineMenu.tsx       right-click menu and clip export
      MarksView.tsx          "my marks" page across all recordings
      Sidebar.tsx            recording list, join mode, names and words, theme
      WordList.tsx, Logo.tsx, Footer.tsx, Skeleton.tsx
scripts/
  prepare.mjs                audio copy, loudness, recording list
  transcribe.mjs             10-minute pieces → whisper.cpp
  analyze.mjs                clean transcript, all flags, chunks for Claude
  merge.mjs                  join / split recordings
  export.mjs                 the shareable zip
  REVIEW.md                  rules for Claude's transcript review
```

---

## Privacy

> [!IMPORTANT]
> Nothing leaves your computer. There is no server, no telemetry and no cloud transcription.

- Recordings, transcripts, flags, your marks and your child's name live only in `data/`, `recordings/` and
  `exports/`. All three are excluded from git.
- Nothing is sent anywhere. Transcription and analysis run locally. Claude's review reads the transcript text inside
  your own Claude Code session.
- Recordings contain other children and staff. Keep that in mind before exporting or sharing a clip.

---

## Limits

> [!CAUTION]
> This tool points you at moments. It does not judge what happened. Always listen yourself before drawing any
> conclusion.

- **The transcript is rough.** Distant voices, many children talking at once and background noise make it wrong
  often, especially with names. Treat every line as a hint.
- **Flags are a starting point.** Something can matter without being loud or said in words the model catches.
  Listening to the flags doesn't replace listening.
- **Speed.** Transcription runs at about 6× real time on Apple Silicon, so a 5-hour recording takes about 50 minutes.
  On Windows it depends on the processor, and on whether you use a CUDA build with an NVIDIA graphics card.
- **One computer.** Marks are stored next to the recordings, with no sync between computers. A shared copy keeps its
  own marks.

---

## Troubleshooting

| Problem | What to do |
|---|---|
| A recording says **נעצר** (stopped) | The run stopped, or hasn't reported for 10 minutes. Run `transcribe.mjs` again; it resumes. |
| Lots of "אדוני היושב-ראש" or other nonsense | That's Whisper inventing text over noise. It is filtered out; a rare line can slip through. |
| A name is never flagged | Add the variants the model writes, such as nicknames or misspellings, in **הילד/ה שלי** (my child). |
| The shared copy opens blank | Open it from the unzipped folder, not from inside the zip, and keep `assets/` and `data/` next to the HTML file. |
| No sound in the shared copy | Try Chrome. Make sure the `data/<id>/audio.m4a` files were unzipped. |
| A joined day won't join | All its recordings must be fully transcribed first. |
| Windows: every piece says **FAILED (exit ENOENT)** | `whisper-cli.exe` wasn't found. Set `WHISPER_CLI` to its full path (see [Setup](#setup)) and open a new PowerShell window. |
| Windows: `ffmpeg` is not recognized | Open a new PowerShell window after installing it, then try `ffmpeg -version` again. |

---

<div align="center">
<img src="docs/assets/logo.svg" width="36" height="36" alt="">
<br>
<sub><b>אוזן קשבת</b> · built to listen carefully, locally.</sub>
</div>
