# MeccaFix secure setup (Expo SDK 58)

## What changed
- Added `services/api.js` and corrected the three diagnostic screens to import it from `../services/api`.
- The mobile app now sends text, image, and voice requests to your own backend. No OpenAI secret is bundled in the app.
- Added an Express backend with text diagnosis, image analysis, and audio transcription endpoints, upload limits, basic rate limiting, and safer error messages.
- Kept your existing navigation, screens, assets, and Expo SDK 58 dependencies.

## 1. Backend setup
1. Open a terminal in the `backend` folder.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Put your NEW OpenAI secret key in `backend/.env` as `OPENAI_API_KEY=...`. Never put it in the mobile app or send it to anyone.
5. Run `npm run dev`.
6. Visit `http://localhost:3000/health`. You should see `{"ok":true,"service":"MeccaFix API"}`.

## 2. Mobile app setup
1. In the project root (same folder as `App.js` and `package.json`), create `.env` from `.env.example`.
2. Set `EXPO_PUBLIC_API_URL` to your computer's reachable LAN address, for example `http://192.168.1.125:3000`. Use the actual current Wi-Fi IPv4 address of your computer, not this example if it has changed.
3. Keep the phone and computer on the same Wi-Fi for local testing. A VPN or firewall may block access.
4. Run `npm install` in the project root if needed, then `npx expo start -c`.

## Important security notes
- `EXPO_PUBLIC_API_URL` is not secret; it only tells the app where the backend lives.
- `OPENAI_API_KEY` belongs only in `backend/.env`.
- Revoke any OpenAI key that was previously placed in the mobile app, app config, source code, or shared ZIP, and use a newly created key only on the backend.
- Do not commit either `.env` file.
- This backend is suitable for local development/testing. Before public production deployment, add authentication, stricter CORS, monitoring, and abuse/cost controls.

## Endpoints
- `GET /health`
- `POST /api/chat` JSON `{ "messages": [{"role":"user","content":"..."}] }`
- `POST /api/image` multipart field `image`
- `POST /api/voice` multipart field `audio`
