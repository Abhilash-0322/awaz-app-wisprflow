# Awaaz Health

> **Built for the [Scaler × Wispr Flow Hackathon](https://hackos.scaler.com/wispr/dashboard.html) ("India Runs on Voice")**

Awaaz Health is a mobile-first, responsive **PWA-ready, voice-first personal healthcare companion** designed for Indian households, elderly parents (55+), and rural or semi-urban users who are uncomfortable reading or typing.

---

## Problem Statement

Most digital healthcare apps are English-first, text-heavy, and require complex manual navigation—excluding millions of elderly and non-English-speaking Indians who struggle to describe symptoms in writing, decipher handwritten prescriptions or medicine strips, and remember daily medication schedules.

**Awaaz Health** replaces typing and menus with a single **`120px` pulsing mic button** driven by a central `VoiceOrchestrator` state machine (`Idle → Listening → Processing → Speaking → Action`), supporting **English, Hinglish, Hindi, Bengali, Tamil, and Marathi** with natural self-correction handling, household noise filtering, red-flag emergency escalation (`108`), camera medicine scanning, and Web Push pill reminders.

---

## Tech Stack

- **Voice Recognition & Speech Cleanup (STT)**:
  - **Wispr Flow** (`src/voice/wisprClient.ts`): Primary cloud STT (`16kHz` mono WAV + Indian medical dictionary context) for handling natural pauses, filler words, and mid-sentence self-corrections (e.g., *"Subah... nahi shaam 8 baje BP ki goli"* → `8:00 PM`).
  - **Groq Whisper (`whisper-large-v3-turbo`)**: Tier 2 cloud STT fallback with `100Hz` high-pass filtering and adaptive VAD silence auto-stop.
  - **Browser Web Speech API**: Tier 3 zero-config fallback with medical term reranking.
- **Conversational Orchestration & Guardrails**:
  - **Groq `openai/gpt-oss-120b`**: Natural, 2–3 turn symptom conversation, home-care guidance, and check-in/reminder scheduling (`src/orchestrator/groqLlm.ts`).
  - **Safety Guardrails** (`src/orchestrator/guardrails.ts`): Instant red-flag escalation (`tel:108`, saved doctor, emergency contact), strict non-diagnosis/non-prescribing rules, ≤ 3 short sentences per spoken reply, and anti-profanity/medical-scope boundaries.
- **Voice Output (TTS)**:
  - **3-Tier TTS Waterfall** (`src/voice/tts.ts`): **Google Gemini Live (`models/gemini-3.8-live`)** → **Groq Orpheus (`canopylabs/orpheus-v1-english`)** → **Browser Web Speech Synthesis** (with a persistent *3-Tier Voice* vs. *Browser TTS Only* toggle in Settings).
- **Medicine & Prescription Reader (Vision)**:
  - **Google Gemini Live Multimodal (`models/gemini-3.8-live`)** with **Tesseract.js (`tesseract.js`)** local OCR fallback (`src/vision/medicineOcr.ts`), partial-text/packaging feedback, and strict unclear-handwriting guardrails.
- **Frontend, Persistence & PWA**:
  - **React 19**, **TypeScript**, **Vite**, **Tailwind CSS v4** (Apollo 24|7-inspired high-contrast Light & Dark modes, responsive mobile + landscape desktop layout).
  - **IndexedDB** (`src/reminders/db.ts`) + **Service Worker & Web Push** (`public/sw.js`, `public/manifest.json`) for offline caching, `Le li (Taken)` / `10 min baad` dose loops, and caregiver adherence logs.
  - **Testing & Deployment**: **Vitest**, **Docker Compose**, and **Vercel**.

---

## Setup Steps

### 1. Clone & Configure Environment Variables
```bash
git clone https://github.com/Abhilash-0322/awaz-app-wisprflow.git
cd awaz-app-wisprflow
cp .env.example
```
Edit `.env.local` and add your keys (optional—the app also runs with local browser fallbacks if omitted):
```env
VITE_GROQ_API_KEY=your_groq_api_key_here
VITE_GEMINI_API_KEY=your_gemini_api_key_here
```
*(You can also add your **Wispr Flow API Key** directly inside the app's **Settings** drawer.)*

### 2. Run Locally with Node.js
```bash
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

To run tests and production build:
```bash
npm test
npm run build
```

### 3. Or Run with Docker Compose
```bash
docker compose up
```
This installs dependencies automatically and starts the app on `http://localhost:5173` (printing a non-blocking reminder if `VITE_GROQ_API_KEY` is unset).

### 4. Deploy to Vercel
- Import the repository in Vercel (`Framework: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
- Add `VITE_GROQ_API_KEY` and `VITE_GEMINI_API_KEY` under **Project Settings → Environment Variables**.
