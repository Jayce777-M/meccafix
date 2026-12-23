# MeccaFix

MeccaFix is a React Native / Expo automotive assistant that lets users describe vehicle issues through text, voice, or images and receive AI-generated guidance.

## What's included in this UI refresh

- Dark navy, electric-blue and cyan visual theme.
- Redesigned home screen and diagnosis-method cards.
- Refreshed text, image and voice diagnosis screens.
- Clearer loading, recording, preview and result states.
- Redesigned settings, profile and vehicle list.
- Updated welcome screen and navigation/tab styling.

## Run locally

1. Install dependencies with `npm install`.
2. Create a root `.env` file containing your public API base URL:
   `EXPO_PUBLIC_API_URL=http://YOUR_BACKEND_HOST:3000`
3. Configure the backend separately using `backend/.env` and `backend/.env.example`.
4. Start the backend in its own terminal.
5. Start Expo with `npx expo start -c`.

Do not commit `.env` files or API secrets. The mobile app should contain only the public backend URL; the OpenAI API key belongs on the backend.

## Important

The current API URL must point to a backend reachable by the device. A local Wi-Fi IP is suitable only for testing on that same network. Use a hosted HTTPS backend before sharing the app publicly.

AI-generated vehicle guidance is informational and does not replace inspection by a qualified mechanic.
