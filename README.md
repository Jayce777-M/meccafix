# MeccaFix

**Your vehicle, understood.**

MeccaFix is an AI-assisted automotive troubleshooting app built with React Native and Expo. It helps drivers describe vehicle problems through text, photos, or voice and receive structured, AI-generated guidance. It also supports vehicle profiles, saved diagnosis history, and repair cost estimates.

> **Important:** MeccaFix provides informational guidance only. It is not a substitute for a qualified mechanic, a physical inspection, or emergency roadside assistance. AI-generated diagnoses and estimates can be incomplete or inaccurate.

## Features

- **Text diagnosis** — describe symptoms and ask follow-up questions.
- **Photo diagnosis** — submit an image of a warning light, damaged part, leak, or other visible issue.
- **Voice diagnosis** — record a spoken description for transcription and analysis.
- **Structured assessments** — review possible causes, severity, recommended next steps, and safety guidance.
- **Vehicle garage** — save vehicle profiles and use the selected vehicle as diagnosis context.
- **Vehicle dashboards** — review vehicle-related diagnosis summaries and insights.
- **Diagnosis history** — search, filter, and revisit saved reports.
- **Repair cost estimator** — view AI-generated parts and labour planning ranges.

## Screenshots

The screenshots below show the app's main flows. Demo vehicle names and diagnosis content are illustrative.

| Home dashboard | Text diagnosis |
|---|---|
| ![MeccaFix home dashboard](assets/readme/home.png) | ![MeccaFix text diagnosis](assets/readme/text-diagnosis.png) |

| Photo diagnosis | Voice diagnosis |
|---|---|
| ![MeccaFix photo diagnosis](assets/readme/photo-diagnosis.png) | ![MeccaFix voice diagnosis](assets/readme/voice-diagnosis.png) |

| Diagnosis history | Repair cost estimator |
|---|---|
| ![MeccaFix diagnosis history](assets/readme/diagnosis-history.png) | ![MeccaFix repair cost estimator](assets/readme/repair-estimator.png) |

## Technology

- React Native and Expo
- JavaScript
- Node.js and Express
- Supabase Authentication
- OpenAI API
- AsyncStorage and Expo SecureStore
- Axios
- Node.js built-in test runner
- GitHub Actions

## Repository structure

```text
.
├── assets/             # App icons and visual assets
├── backend/            # Express API and server configuration
├── components/         # Shared UI components
├── screens/            # App screens
├── services/           # API, auth, vehicle and storage services
├── .github/workflows/  # Continuous integration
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

From the `backend/` directory:

```bash
npm test
```

The backend uses Node.js's built-in test runner. Tests cover health and status endpoints, authentication enforcement, malformed JSON handling, and core input and diagnosis normalization. They run without OpenAI or Supabase credentials and do not make paid AI requests.

GitHub Actions runs the backend test suite on pushes to `main` and `production-readiness`, and on pull requests targeting `main`.

## Security

- Never commit `.env` files, access tokens, private keys, or service-role credentials.
- Keep the OpenAI secret key on the backend only.
- The mobile app should use the Supabase publishable/anon key; never put a Supabase service-role key in the app.
- Keep backend authentication and rate limiting enabled.
- Rotate any credential that has ever been exposed.

## Project status

MeccaFix is a completed working portfolio project. Its core app flows have been manually tested, and the backend automated test suite passes in local development and GitHub Actions. The repository is shared for learning, review, and demonstration; it is not presented as a fully supported public production service.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

## Disclaimer

AI-generated diagnoses and repair estimates may be incomplete or inaccurate. Do not rely on MeccaFix to determine whether a vehicle is safe to drive. For warning lights, unusual noises, braking or steering problems, fluid leaks, overheating, or other safety concerns, consult a qualified automotive professional.
