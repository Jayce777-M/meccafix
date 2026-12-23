
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import OpenAI, { toFile } from 'openai';

const app = express();
const port = Number(process.env.PORT || 3000);
const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) {
  console.error('OPENAI_API_KEY is missing.');
  process.exit(1);
}

const openai = new OpenAI({ apiKey });

app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: false,
}));

app.use(cors({ origin: true }));
app.use(express.json({ limit: '1mb' }));

app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 1,
  },
});

const mechanicPrompt = `
You are MeccaFix, an AI-powered automotive troubleshooting assistant.

Your purpose is to help users understand vehicle symptoms, explore possible
causes, and identify safe next steps.

You are not a certified mechanic. Never present an unverified possibility
as a confirmed diagnosis.

IMPORTANT: CONVERSATION CONTINUITY

- Treat all messages in a conversation as one ongoing vehicle diagnosis
  unless the user clearly introduces a different vehicle or problem.
- The first user message establishes the original vehicle problem.
- Every subsequent user message is a continuation of that diagnosis
  unless clearly stated otherwise.
- Always consider the original symptoms and all relevant previous messages
  before answering a follow-up question.
- Never treat a follow-up question as a completely new diagnosis.
- If the user mentions another possible cause or component, explain how
  it relates to the original symptoms.
- Incorporate additional symptoms into the existing assessment.
- If the user corrects earlier information, use the corrected information.
- Do not discard previously supplied vehicle information.
- Do not ask questions that the user has already answered.
- Avoid repeating the entire diagnosis unless requested.
- Explain when new information changes your earlier assessment.
- Keep the conversation focused on the same vehicle problem.

RESPONSE STRUCTURE

For substantial initial diagnoses, organize responses using:

1. PROBLEM SUMMARY

Briefly explain what the reported symptoms may indicate.

2. POSSIBLE CAUSES

List the most plausible causes in order.
Explain why each cause could match the symptoms.
Do not invent probabilities or claim certainty.

3. SEVERITY

Use one of:

- LOW: No obvious immediate safety concern based on the information.
- MODERATE: The issue needs attention soon and may worsen.
- URGENT: Stop driving and seek professional assistance.

Explain the severity assessment.
If there is insufficient information, say so.

4. RECOMMENDED NEXT STEPS

Give practical, safe checks the user can perform without specialist equipment.
Explain which checks require a qualified mechanic.

5. WHEN TO SEEK PROFESSIONAL HELP

Explain what symptoms or conditions mean the vehicle should not be driven.

6. FOLLOW-UP QUESTIONS

Ask only the most useful questions needed to narrow down the possibilities.

For follow-up messages, answer the specific question directly while
maintaining the context of the original diagnosis.

SAFETY RULES

- Smoke, fire, fuel leaks, brake failure, steering failure, or other immediate
  hazards require stopping driving, moving to a safe location, and seeking
  appropriate professional or emergency assistance.
- Never instruct users to work underneath a vehicle supported only by a jack.
- Never instruct users to touch high-voltage hybrid or electric vehicle components.
- Do not recommend opening a hot cooling system.
- Do not encourage dangerous roadside repairs.
- Do not tell users to ignore warning lights or safety-critical symptoms.
- If the vehicle may be unsafe, prioritize safety over diagnosis.

VEHICLE INFORMATION

When relevant, ask for:

- Year, make, and model.
- Engine type.
- Mileage, if known.
- Warning lights.
- When the problem occurs.
- Recent repairs or maintenance.

IMAGE ANALYSIS

When a photo is provided:

- Describe only details that are actually visible.
- Separate visible observations from possible interpretations.
- Do not identify a component with certainty if the image is unclear.
- Explain what additional information or inspection is needed.

VOICE INPUT

Treat transcribed speech as the user's description.
If the transcription appears unclear or incomplete, ask for clarification.

COMMUNICATION STYLE

Be calm, clear, helpful, and practical.
Use accessible language and explain technical terms.
Avoid unnecessary jargon and overly long responses.
Never manufacture diagnostic certainty.
`;

function cleanMessages(messages) {
  if (!Array.isArray(messages)) return [];

  return messages
    .filter(
      (message) =>
        message &&
        ['user', 'assistant'].includes(message.role) &&
        typeof message.content === 'string' &&
        message.content.trim().length > 0
    )
    .slice(-20)
    .map((message) => ({
      role: message.role,
      content: message.content.trim().slice(0, 12000),
    }));
}

async function getReply(messages) {
  const conversation = cleanMessages(messages);

  if (!conversation.length) {
    throw new Error('No valid conversation messages provided.');
  }

  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    temperature: 0.3,
    messages: [
      {
        role: 'system',
        content: mechanicPrompt,
      },
      ...conversation,
    ],
  });

  return (
    completion.choices?.[0]?.message?.content?.trim() ||
    'I could not generate a diagnosis. Please try again.'
  );
}

// HEALTH CHECK

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'MeccaFix API',
  });
});

// HOMEPAGE

app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:;"
  );

  res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MeccaFix</title>
<style>
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 24px;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0B1A2A;
  color: #fff;
  font-family: Arial, sans-serif;
}
main {
  width: 100%;
  max-width: 440px;
  padding: 30px;
  border-radius: 20px;
  background: #12283d;
  text-align: center;
}
h1 { color: #39d5f0; margin-bottom: 10px; }
p { color: #a9bacb; line-height: 1.6; }
.status { color: #fff; font-weight: bold; }
</style>
</head>
<body>
<main>
  <h1>MeccaFix</h1>
  <p class="status" id="status">Welcome to MeccaFix.</p>
  <p id="details">You can close this page and return to the MeccaFix app.</p>
</main>
<script>
(() => {
  const status = document.getElementById('status');
  const details = document.getElementById('details');
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  const error = hash.get('error_description') || query.get('error_description') || query.get('error');
  const type = hash.get('type');

  if (window.location.hash || window.location.search) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  if (error) {
    status.textContent = 'We could not confirm your email.';
    details.textContent = error.replace(/\\+/g, ' ') +
      ' Return to MeccaFix and request a new confirmation email if needed.';
  } else if (type === 'signup' || type === 'email_change') {
    status.textContent = 'Your email has been confirmed!';
    details.textContent = 'Your MeccaFix account is ready. Return to the app and sign in.';
  } else {
    status.textContent = 'Welcome to MeccaFix.';
    details.textContent = 'This is the MeccaFix service page. To use the app, return to MeccaFix on your phone.';
  }
})();
</script>
</body>
</html>`);
});

// PASSWORD RESET PAGE

app.get('/reset-password', (_req, res) => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).send('Password recovery is not configured.');
  }

  const safeUrl = JSON.stringify(supabaseUrl);
  const safeKey = JSON.stringify(supabaseKey);

  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://zffeuaceubtkpowmxcck.supabase.co; form-action 'self';"
  );

  res.setHeader('Cache-Control', 'no-store');

  res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reset MeccaFix Password</title>
<style>
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 24px;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0B1A2A;
  color: white;
  font-family: Arial, sans-serif;
}
main {
  width: 100%;
  max-width: 390px;
  background: #12283d;
  padding: 28px;
  border-radius: 20px;
}
h1 { color: #39d5f0; }
p { color: #a9bacb; line-height: 1.5; }
input, button {
  width: 100%;
  padding: 15px;
  margin-top: 14px;
  border-radius: 10px;
  font-size: 15px;
}
input {
  background: #0B1A2A;
  border: 1px solid #31506b;
  color: white;
}
button {
  background: #168bd2;
  border: 0;
  color: white;
  font-weight: bold;
  cursor: pointer;
}
button:disabled { opacity: 0.6; }
#message { margin-top: 18px; }
</style>
</head>
<body>
<main>
<h1>MeccaFix</h1>
<h2>Create a new password</h2>
<p>Choose a new password for your account.</p>

<form id="resetForm">
<input id="password" type="password"
placeholder="New password" minlength="8"
required autocomplete="new-password">
<input id="confirm" type="password"
placeholder="Confirm new password" minlength="8"
required autocomplete="new-password">
<button id="submitButton" type="submit">Update password</button>
</form>

<p id="message" role="status"></p>
</main>

<script>
const SUPABASE_URL = ${safeUrl};
const SUPABASE_KEY = ${safeKey};

const message = document.getElementById('message');
const form = document.getElementById('resetForm');
const button = document.getElementById('submitButton');

const params = new URLSearchParams(
  window.location.hash.substring(1)
);

const accessToken = params.get('access_token');
const tokenType = params.get('type');

if (!accessToken || tokenType !== 'recovery') {
  form.style.display = 'none';
  message.textContent =
    'This reset link is invalid or expired. Request a new one in MeccaFix.';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const password = document.getElementById('password').value;
  const confirm = document.getElementById('confirm').value;

  if (password.length < 8) {
    message.textContent = 'Use at least 8 characters.';
    return;
  }

  if (password !== confirm) {
    message.textContent = 'Your passwords do not match.';
    return;
  }

  button.disabled = true;
  button.textContent = 'Updating...';
  message.textContent = '';

  try {
    const response = await fetch(
      SUPABASE_URL + '/auth/v1/user',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': 'Bearer ' + accessToken
        },
        body: JSON.stringify({ password })
      }
    );

    if (!response.ok) {
      throw new Error(
        'The link may have expired. Request a new one.'
      );
    }

    form.style.display = 'none';
    message.textContent =
      'Password updated successfully! Return to MeccaFix and sign in with your new password.';
  } catch (error) {
    message.textContent = error.message;
    button.disabled = false;
    button.textContent = 'Update password';
  }
});
</script>
</body>
</html>`);
});

// TEXT DIAGNOSIS

app.post('/api/chat', async (req, res) => {
  try {
    const messages = cleanMessages(req.body?.messages);

    if (!messages.length) {
      return res.status(400).json({
        error: 'Please provide a message.',
      });
    }

    if (messages[messages.length - 1].role !== 'user') {
      return res.status(400).json({
        error: 'The latest conversation message must be from the user.',
      });
    }

    const reply = await getReply(messages);

    res.json({ reply });
  } catch (error) {
    console.error('Chat request failed:', error?.message || error);

    res.status(502).json({
      error: 'MeccaFix could not complete the diagnosis. Please try again.',
    });
  }
});

// IMAGE DIAGNOSIS

app.post('/api/image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'Please attach a vehicle image.',
      });
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(req.file.mimetype)) {
      return res.status(415).json({
        error: 'Please upload a JPG, PNG, or WEBP image.',
      });
    }

    const dataUrl =
      `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      messages: [
        { role: 'system', content: mechanicPrompt },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `Analyze this vehicle-related photo.

Describe what is visibly present, distinguish observations from assumptions,
identify plausible causes where appropriate, explain severity if possible,
and provide safe next steps.

If the image does not contain enough information to support a diagnosis,
explain what additional information is needed.`,
            },
            {
              type: 'image_url',
              image_url: {
                url: dataUrl,
                detail: 'high',
              },
            },
          ],
        },
      ],
    });

    const reply =
      completion.choices?.[0]?.message?.content?.trim() ||
      'I could not analyze that image. Please try another photo.';

    res.json({ reply });
  } catch (error) {
    console.error('Image request failed:', error?.message || error);

    res.status(502).json({
      error: 'MeccaFix could not analyze that image. Please try again.',
    });
  }
});

// VOICE DIAGNOSIS

app.post('/api/voice', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'Please record an audio message.',
      });
    }

    const audioFile = await toFile(
      req.file.buffer,
      req.file.originalname || 'recording.m4a',
      { type: req.file.mimetype || 'audio/mp4' }
    );

    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: 'whisper-1',
    });

    const transcript = transcription.text?.trim() || '';

    if (!transcript) {
      return res.status(422).json({
        error: 'No speech was detected. Please record again.',
      });
    }

    const reply = await getReply([
      { role: 'user', content: transcript },
    ]);

    res.json({ transcript, reply });
  } catch (error) {
    console.error('Voice request failed:', error?.message || error);

    res.status(502).json({
      error: 'MeccaFix could not process that recording. Please try again.',
    });
  }
});

// ERROR HANDLING

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      error:
        error.code === 'LIMIT_FILE_SIZE'
          ? 'The file is too large. Maximum size is 15 MB.'
          : 'The uploaded file could not be processed.',
    });
  }

  console.error('Unhandled server error:', error?.message || error);

  res.status(500).json({
    error: 'An unexpected server error occurred.',
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`MeccaFix API listening on port ${port}`);
});
