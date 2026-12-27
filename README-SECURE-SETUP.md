# MeccaFix secure setup

This guide covers local configuration for the mobile app and Express backend. See [README.md](README.md) for the project overview and full setup instructions.

## Environment files

Create a root `.env` from `.env.example` with:

- `EXPO_PUBLIC_API_URL`: backend URL reachable by the device.
- `EXPO_PUBLIC_SUPABASE_URL`: Supabase project URL.
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`: Supabase publishable/anon key.

Create `backend/.env` from `backend/.env.example` with:

- `OPENAI_API_KEY`: secret OpenAI API key (backend only).
- `SUPABASE_URL`: Supabase project URL used by the backend to verify sessions.
- `SUPABASE_ANON_KEY`: Supabase publishable/anon key used for session verification.
- `PORT`: local backend port; the hosting provider may supply this automatically.

## Security rules

- Never commit either `.env` file.
- Never put the OpenAI key or a Supabase service-role key in the mobile app.
- Do not paste secrets into issues, pull requests, screenshots, logs, or chat.
- Rotate credentials immediately if they are exposed.
- Keep authentication and request limits enabled on the backend.

The root and backend `.gitignore` files exclude local environment files. Verify your Git history before making this repository public; removing a secret from the latest commit does not remove it from earlier commits.
