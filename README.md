# HintAI

**A free, private AI overlay for your Mac. Ask about your screen, listen to a conversation, and get answers in your own words, using your own API key.**

HintAI floats above whatever you are doing as a small translucent bar. Type a question, capture part of your screen, or let it listen to a call, and it answers with Gemini. Your resume, notes and prepared answers live in a local knowledge base, so replies sound like you and a saved answer shows up instantly.

![HintAI overlay answering a question, with the saved answer shown first](images/hintai-overlay.png)

<p align="center"><i>The overlay answering "Tell me about yourself": your saved answer appears instantly, then the model adds follow-up points. Rendered over a sample backdrop.</i></p>

---

## What it does

### Ask
- Type a question, or dictate it with push-to-talk.
- Capture the whole screen or drag-select a region and attach it to your question.
- Answers stream in as Markdown. Chats are saved locally so you can search them later.

### Listen
- Transcribes your microphone and system audio.
- Detects when someone stops speaking and answers automatically, so the response is ready before you need it.
- Quick-action chips for common follow-ups.

### Knowledge
Upload your own material once and HintAI uses it in every answer.

![Knowledge page with documents and saved answers](images/hintai-knowledge.png)

- **Documents:** PDFs, images and text or code files (up to 18 MB each). PDFs and images are read once with your Gemini key; text files never leave your Mac. Word or Pages files should be exported to PDF first.
- **Fast local search:** your question is matched against your documents on your machine in milliseconds, and only the few most relevant passages are added to the prompt.
- **Saved answers:** write a question and answer, or tap the bookmark on any reply. When a similar question comes up in Ask or Listen mode, your answer is shown immediately, before the model responds.

### Stealth
- The overlay and dashboard windows are excluded from screen capture and screen sharing.
- It never takes focus from the app you are in, and floats above full-screen apps.
- The Dock icon is hidden by default, and it does not launch at login.
- Global shortcuts (all remappable):

| Action | Default |
| --- | --- |
| Show / hide the overlay | `⌘ \` |
| Refocus the input box | `⌘ ⇧ I` |
| Voice input | `⌘ ⇧ A` |
| Capture a screenshot | `⌘ ⇧ S` |
| Start / stop system audio | `⌘ ⇧ M` |
| Open the dashboard | `⌘ ⇧ D` |
| Move the overlay | hold `⌘` + arrow keys |

> **Honest limits.** Hiding from screen sharing relies on macOS window protection. macOS still shows its own microphone and screen-recording indicators, and software that inspects running processes can see the app. Check your meeting, interview or exam rules before using any assistant; HintAI does not make that decision for you.

### Private by design
- **Your keys, your account.** Gemini and ElevenLabs keys are stored in the macOS Keychain, not in plain files or browser storage.
- **No telemetry, no accounts, no update server.** Nothing is sent anywhere except to Google (and ElevenLabs, only if you choose it).
- **Local data.** Chats, documents and saved answers live in a SQLite database on your Mac.

---

## Models and speech-to-text

| | Default | Other options |
| --- | --- | --- |
| Answers | Gemini 3.5 Flash-Lite (fast and free-tier friendly) | Gemini Flash / Pro, or any provider you add in **Dev space** with a curl template (OpenAI, Claude, Grok, Groq, Mistral, OpenRouter, Ollama and more) |
| Speech-to-text | Gemini (same key) | ElevenLabs Scribe v2 (needs its own key), or Whisper, Deepgram and others via curl templates |

Choose both on the **Dashboard**. Gemini keys are free to create in [Google AI Studio](https://aistudio.google.com/apikey).

![Dashboard with key and model settings](images/hintai-dashboard.png)

---

## Speed

- Screenshots are scaled to at most 1920 px and sent as JPEG, roughly ten times smaller than a full-resolution PNG.
- Listen mode sends 16 kHz audio, which is all speech recognition needs, and answers after about 0.8 s of silence.
- The knowledge index is built in memory at startup, so lookups add no network round trip.

---

## Install

HintAI is built from source. You need macOS, [Node.js](https://nodejs.org) 20 or newer, [Rust](https://rustup.rs), and the Xcode command line tools (`xcode-select --install`).

```bash
git clone https://github.com/d3vSoup/HintAI.git
cd HintAI
npm install
npm run tauri build
```

The app is created at `src-tauri/target/release/bundle/macos/HintAI.app`. Drag it to Applications and open it.

To run in development instead: `npm run tauri dev`.

### First run

1. Open the **Dashboard** (`⌘ ⇧ D`), paste your Gemini API key and press **Save**.
2. Grant **Screen Recording** and **Microphone** access when macOS asks (System Settings → Privacy & Security). Restart the app after granting.
3. If macOS asks about Keychain access, choose **Always Allow**.
4. Add your resume and notes on the **Knowledge** page.

---

## Project layout

```
src/                 React + TypeScript interface
  lib/knowledge/     document ingestion, local search, saved answers
  lib/storage/       settings and Keychain key handling
  pages/             overlay, dashboard, knowledge, chats, settings
src-tauri/src/       Rust backend
  capture.rs         screenshots and region selection
  speaker/           microphone and system audio capture
  activate.rs        key storage (macOS Keychain)
  db/                SQLite migrations
```

Built with [Tauri 2](https://tauri.app), React 19, Vite and Tailwind CSS 4.

---

## Status

Developed and tested on macOS. The Windows and Linux code inherited from upstream is still in the tree but has not been tested in this fork.

## Credits and license

HintAI is a fork of [Pluely](https://github.com/iamsrikanthnani/pluely) v0.1.9 by Srikanth Nani, which was released under the GPL-3.0 license. The changes in this repository (privacy hardening, Keychain storage, knowledge base and saved answers, faster capture and audio, ElevenLabs support, new interface) are released under the same **GPL-3.0** license. See [LICENSE](LICENSE).

HintAI is not affiliated with Pluely or Cluely.
