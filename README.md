# MeccaFix

**AI-assisted automotive troubleshooting through text, images, and voice.**

MeccaFix is a React Native and Expo application that helps vehicle owners describe a problem and receive structured, AI-generated troubleshooting guidance. Users can manage vehicles, review diagnosis history, and explore repair estimates.

> MeccaFix provides informational guidance only. It is not a substitute for a qualified mechanic, a physical inspection, or an emergency roadside service.

## Features

- **Text diagnosis** — describe symptoms and ask follow-up questions.
- **Image diagnosis** — submit a photo related to a vehicle issue.
- **Voice diagnosis** — record a spoken description for transcription and analysis.
- **Structured reports** — review problem summaries, possible causes, severity, recommended next steps, and safety guidance.
- **Vehicle garage** — keep vehicle profiles and use the selected vehicle as diagnosis context.
- **Diagnosis history** — save and revisit previous reports.
- **Repair estimates** — request AI-assisted repair cost estimates.
- **Maintenance and service records** — organize vehicle maintenance information.

## Technology

- React Native and Expo
- JavaScript
- Node.js and Express
- Supabase Authentication
- OpenAI API
- AsyncStorage and Expo SecureStore
- Axios

## Repository structure

```text
.
├── assets/             # App icons and visual assets
├── backend/            # Express API and server configuration
├── components/         # Shared UI components
├── screens/            # App screens
├── services/           # API, auth, vehicle and storage services
├── App.js
├── app.json
├── index.js
└── package.json
```

## Run locally

### Requirements

- Node.js 20 or newer
- npm
- Expo Go or an Android/iOS development environment
- A Supabase project
- An OpenAI API key for the backend

### 1. Configure the mobile app

From the repository root, copy `.env.example` to `.env` and fill in the values:

```env
EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:3000
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

Use your computer's LAN IP when testing on the same Wi-Fi network. The API URL must be reachable from the device.

Install dependencies and start Expo:

```bash
npm install
npx expo start -c
```

### 2. Configure the backend

Open a separate terminal in `backend/`. Copy `backend/.env.example` to `backend/.env` and configure:

```env
OPENAI_API_KEY=YOUR_OPENAI_SECRET_KEY
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
PORT=3000
```

Then run:

```bash
npm install
npm run dev
```

The backend health endpoint is available at `http://localhost:3000/health`.

### 3. Run backend tests

The backend uses Node.js's built-in test runner, so no separate test framework is required.

From the `backend/` directory:

```bash
npm test
```

The automated suite checks the health and status endpoints, unauthenticated API access, malformed JSON handling, and core input/diagnosis normalization helpers. Tests run without OpenAI or Supabase credentials and do not make paid AI requests.

GitHub Actions runs the backend test suite on pushes to `main` and `production-readiness`, and on pull requests targeting `main`.

## Security

- Never commit `.env` files, access tokens, private keys, or service-role credentials.
- The OpenAI secret key belongs only on the backend.
- The mobile app uses the Supabase publishable/anon key; never put a Supabase service-role key in the app.
- Keep backend authentication and rate limiting enabled.
- Rotate any credential that has ever been exposed.

## Project status

MeccaFix is a working portfolio project. Text, image, and voice diagnosis, structured diagnosis cards, and diagnosis history have been tested in the current development build. This repository is shared for learning, review, and demonstration; it is not presented as a fully supported public production service.

## Disclaimer

AI-generated diagnoses and repair estimates may be incomplete or inaccurate. Do not rely on MeccaFix to determine whether a vehicle is safe to drive. For warning lights, unusual noises, braking or steering problems, fluid leaks, overheating, or other safety concerns, consult a qualified automotive professional.
