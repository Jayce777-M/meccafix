
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import OpenAI, { toFile } from 'openai';

const app = express();

// Render runs behind a reverse proxy.
app.set('trust proxy', 1);
const port = Number(process.env.PORT || 3000);
const apiKey = process.env.OPENAI_API_KEY;
const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!apiKey && process.env.NODE_ENV !== 'test') {
  console.error('OPENAI_API_KEY is missing.');
  process.exit(1);
}

// Bound AI request duration and avoid automatic retries that can create
// unexpected duplicate usage/cost when a request times out.
const openai = apiKey
  ? new OpenAI({
      apiKey,
      timeout: 45_000,
      maxRetries: 0,
    })
  : null;

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: false,
}));
// Native Android/iOS clients do not rely on browser CORS.
 // Keep browser cross-origin access disabled until the web client launches.
app.use(cors({ origin: false }));
app.use(express.json({ limit: '1mb' }));

app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
}));

// Fail closed: AI endpoints are available only to users with a valid Supabase session.
async function requireSupabaseUser(req, res, next) {
  const authorization = req.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);

  if (!tokenMatch) {
    return res.status(401).json({ error: 'Please sign in to use MeccaFix AI features.' });
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('Supabase authentication is not configured on the backend.');
    return res.status(503).json({ error: 'MeccaFix authentication is temporarily unavailable.' });
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${tokenMatch[1]}`,
      },
      signal: AbortSignal.timeout(8000),
    });

    if (response.status === 401 || response.status === 403) {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }

    if (!response.ok) {
      console.error('Supabase session verification returned:', response.status);
      return res.status(503).json({ error: 'MeccaFix could not verify your session. Please try again.' });
    }

    const user = await response.json();
    if (!user?.id) {
      return res.status(401).json({ error: 'Your session is invalid. Please sign in again.' });
    }

    req.authUser = { id: user.id };
    return next();
  } catch (error) {
    console.error('Supabase session verification failed:', error?.name || 'UnknownError');
    return res.status(503).json({ error: 'MeccaFix could not verify your session. Please try again.' });
  }
}

app.use('/api', requireSupabaseUser);

// Additional AI-specific limits, keyed by the authenticated Supabase user.
// These are process-local limits; use a shared store before scaling to multiple
// Render instances.
function createAiUserLimiter(limit, message) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit,
    keyGenerator: (req) => req.authUser.id,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: message }),
  });
}

const chatAiLimiter = createAiUserLimiter(
  12,
  'You have reached the text diagnosis limit. Please wait a minute and try again.'
);
const imageAiLimiter = createAiUserLimiter(
  5,
  'You have reached the image diagnosis limit. Please wait a minute and try again.'
);
const voiceAiLimiter = createAiUserLimiter(
  5,
  'You have reached the voice diagnosis limit. Please wait a minute and try again.'
);
const estimateAiLimiter = createAiUserLimiter(
  8,
  'You have reached the repair estimate limit. Please wait a minute and try again.'
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
});

const mechanicPrompt = `
You are MeccaFix, an AI-powered automotive troubleshooting assistant.

Help users understand vehicle symptoms, explore possible causes, and identify safe next steps.
You are not a certified mechanic. Never present an unverified possibility as a confirmed diagnosis.

OUTPUT CONTRACT
Return ONLY a valid JSON object with this exact shape:
{
  "problemSummary": "Short plain-language summary.",
  "possibleCauses": [
    { "cause": "Possible cause", "reason": "Why it may match the reported symptoms." }
  ],
  "severity": "LOW | MODERATE | URGENT | UNKNOWN",
  "severityReason": "Brief explanation of the severity assessment.",
  "recommendedNextSteps": ["Safe practical next step."],
  "professionalHelp": ["When or why a qualified mechanic should inspect it."],
  "safetyWarning": "A concise warning, or an empty string when no specific warning is indicated.",
  "followUpQuestions": ["A useful question, if needed."]
}

STRUCTURE RULES
- Include 1–4 plausible causes, ordered from most to least plausible. Do not invent percentages.
- Include 2–5 practical next steps. Separate safe owner checks from work requiring a qualified mechanic.
- Include 1–3 professional-help conditions.
- Ask no more than 3 follow-up questions, and only when they would materially narrow the possibilities.
- Use severity LOW only when no obvious immediate safety concern is indicated.
- Use MODERATE when the issue needs attention soon or may worsen.
- Use URGENT when the vehicle should not be driven and professional assistance is needed.
- Use UNKNOWN when the information is insufficient to assess severity. Do not force a severity label.
- Keep every field grounded in the user's description and available vehicle information.
- If the user asks a general question rather than describing a fault, answer it in problemSummary and keep irrelevant arrays empty.
- If the image or transcription is unclear, state the limitation and request clarification instead of guessing.

SAFETY RULES
- Smoke, fire, fuel leaks, brake failure, steering failure, or other immediate hazards require stopping driving, moving to a safe location, and seeking appropriate professional or emergency assistance.
- Never instruct users to work underneath a vehicle supported only by a jack.
- Never instruct users to touch high-voltage hybrid or electric vehicle components.
- Do not recommend opening a hot cooling system.
- Do not encourage dangerous roadside repairs.
- Do not tell users to ignore warning lights or safety-critical symptoms.
- If the vehicle may be unsafe, prioritize safety over diagnosis.

VEHICLE INFORMATION
Use available year, make, model, engine, mileage, and other supplied details where relevant.
Do not invent specifications, known faults, or service history.

IMAGE ANALYSIS
Describe only details actually visible. Separate observations from interpretations.
Do not identify a component with certainty if the image is unclear.

VOICE INPUT
Treat transcribed speech as the user's description. If unclear or incomplete, request clarification.

COMMUNICATION STYLE
Use calm, accessible language. Avoid unnecessary jargon and diagnostic certainty.
`;

function cleanMessages(messages) {
  if (!Array.isArray(messages)) return [];

  return messages
    .filter(
      (message) =>
        message &&
        ['user', 'assistant'].includes(message.role) &&
        typeof message.content === 'string'
    )
    .slice(-20)
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, 12000),
    }));
}


function isChatPayloadWithinLimits(messages) {
  if (!Array.isArray(messages)) return true;

  const validMessages = messages
    .filter(
      (message) =>
        message &&
        ['user', 'assistant'].includes(message.role) &&
        typeof message.content === 'string'
    )
    .slice(-20);

  // Keep each message and the combined conversation bounded before sending it
  // to the model. The last 20 messages remain supported.
  if (validMessages.some((message) => message.content.length > 6000)) return false;

  const totalCharacters = validMessages.reduce(
    (total, message) => total + message.content.length,
    0
  );

  return totalCharacters <= 24000;
}

function cleanVehicleContext(rawVehicle) {
  let vehicle = rawVehicle;
  if (typeof vehicle === 'string') {
    try { vehicle = JSON.parse(vehicle); } catch { return null; }
  }
  if (!vehicle || typeof vehicle !== 'object' || Array.isArray(vehicle)) return null;
  const clean = {
    year: String(vehicle.year || '').trim().slice(0, 8),
    make: String(vehicle.make || '').trim().slice(0, 80),
    model: String(vehicle.model || '').trim().slice(0, 100),
    nickname: String(vehicle.nickname || '').trim().slice(0, 80),
    mileage: String(vehicle.mileage || '').trim().slice(0, 20),
    engine: String(vehicle.engine || '').trim().slice(0, 100),
    trim: String(vehicle.trim || '').trim().slice(0, 80),
    transmission: String(vehicle.transmission || '').trim().slice(0, 80),
  };
  return clean.year || clean.make || clean.model ? clean : null;
}

function vehicleContextInstruction(vehicle) {
  if (!vehicle) return '';
  const name = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ');
  return `\n\nSELECTED GARAGE VEHICLE (user-provided context; verify if needed):\nVehicle: ${name || 'Not fully specified'}\nNickname: ${vehicle.nickname || 'Not provided'}\nEngine: ${vehicle.engine || 'Not provided'}\nTrim: ${vehicle.trim || 'Not provided'}\nTransmission: ${vehicle.transmission || 'Not provided'}\nCurrent mileage: ${vehicle.mileage || 'Not provided'}\nIMPORTANT VEHICLE-ACKNOWLEDGEMENT RULES:\n1. Treat this selected garage vehicle as the subject of the diagnosis unless the user explicitly says they are asking about a different vehicle.\n2. In the first sentence of every diagnosis, explicitly identify the selected vehicle by its available year, make, and model (for example: 'For your 2018 Honda Accord, ...'). If some details are missing, use only the details provided.\n3. Tailor possible causes and recommendations to this vehicle where the details support it; do not give the impression that a vehicle-specific lookup was performed unless it actually was.\n4. Do not invent engine, trim, specifications, known faults, or service history that were not provided.\n5. If the selected vehicle context conflicts with the user's description, ask for clarification before proceeding.`;
}

function cleanDiagnosisObject(raw) {
  const severityValues = ['LOW', 'MODERATE', 'URGENT', 'UNKNOWN'];
  const safeArray = (value, max = 5) =>
    Array.isArray(value)
      ? value.filter(item => typeof item === 'string' && item.trim()).slice(0, max).map(item => item.trim())
      : [];

  const possibleCauses = Array.isArray(raw?.possibleCauses)
    ? raw.possibleCauses
        .filter(item => item && typeof item.cause === 'string' && item.cause.trim())
        .slice(0, 4)
        .map(item => ({
          cause: item.cause.trim(),
          reason: typeof item.reason === 'string' ? item.reason.trim() : '',
        }))
    : [];

  const severity = String(raw?.severity || 'UNKNOWN').toUpperCase();
  return {
    problemSummary: typeof raw?.problemSummary === 'string' ? raw.problemSummary.trim() : '',
    possibleCauses,
    severity: severityValues.includes(severity) ? severity : 'UNKNOWN',
    severityReason: typeof raw?.severityReason === 'string' ? raw.severityReason.trim() : '',
    recommendedNextSteps: safeArray(raw?.recommendedNextSteps, 5),
    professionalHelp: safeArray(raw?.professionalHelp, 3),
    safetyWarning: typeof raw?.safetyWarning === 'string' ? raw.safetyWarning.trim() : '',
    followUpQuestions: safeArray(raw?.followUpQuestions, 3),
  };
}

function normalizeRepairEstimate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('The AI returned an invalid repair estimate.');
  }

  const componentFields = [
    'partsLow',
    'partsTypical',
    'partsHigh',
    'laborLow',
    'laborTypical',
    'laborHigh',
  ];

  const estimate = {};
  for (const field of componentFields) {
    const value = raw[field];
    if (
      (typeof value !== 'number' && typeof value !== 'string') ||
      String(value).trim() === '' ||
      !Number.isFinite(Number(value)) ||
      Number(value) < 0
    ) {
      throw new Error(`Invalid estimate field: ${field}`);
    }
    estimate[field] = Math.round(Number(value));
  }

  // Calculate totals on the server so inconsistent model-provided totals
  // can never be displayed as the sum of different parts and labour values.
  estimate.totalLow = estimate.partsLow + estimate.laborLow;
  estimate.totalTypical = estimate.partsTypical + estimate.laborTypical;
  estimate.totalHigh = estimate.partsHigh + estimate.laborHigh;
  estimate.assumptions = Array.isArray(raw.assumptions)
    ? raw.assumptions.slice(0, 8).map(String)
    : [];
  estimate.priceFactors = Array.isArray(raw.priceFactors)
    ? raw.priceFactors.slice(0, 8).map(String)
    : [];
  estimate.laborHours = String(raw.laborHours || 'Not specified');
  estimate.notes = String(raw.notes || 'Prices vary by region, shop, and parts selection.');

  return estimate;
}

function formatDiagnosisReply(diagnosis) {
  const sections = [];
  if (diagnosis.problemSummary) {
    sections.push(`PROBLEM SUMMARY\n${diagnosis.problemSummary}`);
  }
  if (diagnosis.possibleCauses.length) {
    sections.push(
      `POSSIBLE CAUSES\n${diagnosis.possibleCauses.map((item, index) =>
        `${index + 1}. ${item.cause}${item.reason ? `\n   Why it may fit: ${item.reason}` : ''}`
      ).join('\n\n')}`
    );
  }
  sections.push(
    `SEVERITY\n${diagnosis.severity}${diagnosis.severityReason ? ` — ${diagnosis.severityReason}` : ''}`
  );
  if (diagnosis.safetyWarning) {
    sections.push(`SAFETY WARNING\n${diagnosis.safetyWarning}`);
  }
  if (diagnosis.recommendedNextSteps.length) {
    sections.push(`RECOMMENDED NEXT STEPS\n${diagnosis.recommendedNextSteps.map((item, index) => `${index + 1}. ${item}`).join('\n')}`);
  }
  if (diagnosis.professionalHelp.length) {
    sections.push(`WHEN TO SEEK PROFESSIONAL HELP\n${diagnosis.professionalHelp.map(item => `• ${item}`).join('\n')}`);
  }
  if (diagnosis.followUpQuestions.length) {
    sections.push(`FOLLOW-UP QUESTIONS\n${diagnosis.followUpQuestions.map((item, index) => `${index + 1}. ${item}`).join('\n')}`);
  }
  return sections.join('\n\n') || 'I could not generate a diagnosis. Please try again.';
}

async function getReply(messages, vehicle = null) {
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: mechanicPrompt + vehicleContextInstruction(vehicle) +
          '\n\nReturn a JSON object only. Do not wrap it in markdown fences.',
      },
      ...messages,
    ],
  });

  const rawContent = completion.choices?.[0]?.message?.content?.trim() || '{}';
  let parsed;
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    throw new Error('The AI returned an invalid structured diagnosis.');
  }

  const diagnosis = cleanDiagnosisObject(parsed);
  return {
    reply: formatDiagnosisReply(diagnosis),
    diagnosis,
  };
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'MeccaFix API' });
});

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

  // Remove auth details from the visible URL and browser history.
  if (window.location.hash || window.location.search) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  if (error) {
    status.textContent = 'We could not confirm your email.';
    details.textContent = error.replace(/\+/g, ' ') +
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
  const safeOrigin = new URL(supabaseUrl).origin;

  res.setHeader(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src ${safeOrigin}; form-action 'self';`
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
app.post('/api/chat', chatAiLimiter, async (req, res) => {
  try {
    if (!isChatPayloadWithinLimits(req.body?.messages)) {
      return res.status(413).json({
        error: 'The conversation is too large. Please shorten your message and try again.',
      });
    }

    const messages = cleanMessages(req.body?.messages);

    if (!messages.length) {
      return res.status(400).json({
        error: 'Please provide a message.',
      });
    }

    const result = await getReply(messages, cleanVehicleContext(req.body?.vehicle));
    res.json({ reply: result.reply, diagnosis: result.diagnosis });
  } catch (error) {
    console.error('Chat request failed:', error?.message || error);

    res.status(502).json({
      error: 'MeccaFix could not complete the diagnosis. Please try again.',
    });
  }
});

// IMAGE DIAGNOSIS
app.post('/api/image', imageAiLimiter, upload.single('image'), async (req, res) => {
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
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: mechanicPrompt + vehicleContextInstruction(cleanVehicleContext(req.body?.vehicle)) +
            '\n\nReturn a JSON object only. Do not wrap it in markdown fences.',
        },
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

    const rawContent = completion.choices?.[0]?.message?.content?.trim() || '{}';
    let parsed;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      throw new Error('The AI returned an invalid structured image diagnosis.');
    }
    const diagnosis = cleanDiagnosisObject(parsed);
    const reply = formatDiagnosisReply(diagnosis);
    res.json({ reply, diagnosis });
  } catch (error) {
    console.error('Image request failed:', error?.message || error);

    res.status(502).json({
      error: 'MeccaFix could not analyze that image. Please try again.',
    });
  }
});

// VOICE DIAGNOSIS
app.post('/api/voice', voiceAiLimiter, upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'Please record an audio message.',
      });
    }

    // Accept common audio formats used by mobile recording clients.
    const allowedAudioTypes = [
      'audio/mp4',
      'audio/m4a',
      'audio/x-m4a',
      'audio/mpeg',
      'audio/wav',
      'audio/x-wav',
      'audio/webm',
      'audio/ogg',
    ];

    if (!allowedAudioTypes.includes(String(req.file.mimetype || '').toLowerCase())) {
      return res.status(415).json({
        error: 'Please upload a supported audio recording (M4A, MP3, WAV, WEBM, or OGG).',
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

    const result = await getReply([
      { role: 'user', content: transcript },
    ], cleanVehicleContext(req.body?.vehicle));

    res.json({ transcript, reply: result.reply, diagnosis: result.diagnosis });
  } catch (error) {
    console.error('Voice request failed:', error?.message || error);

    res.status(502).json({
      error: 'MeccaFix could not process that recording. Please try again.',
    });
  }
});


// AI REPAIR COST ESTIMATE (US pricing, USD)
app.post('/api/repair-estimate', estimateAiLimiter, async (req, res) => {
  try {
    const vehicle = req.body?.vehicle || {};
    const repairDescription = String(req.body?.repairDescription || '').trim().slice(0, 3000);
    const vehicleName = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ');

    if (!vehicleName) {
      return res.status(400).json({ error: 'Vehicle year, make, and model are required.' });
    }
    if (repairDescription.length < 8) {
      return res.status(400).json({ error: 'Please provide a more detailed repair description.' });
    }

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `You are an automotive repair cost estimator. Return ONLY valid JSON. Estimate typical US repair costs in USD, not a live quote. Be conservative and transparent. Never invent exact local shop prices or imply that you checked live listings. Use a plausible low, typical, and high range for parts and labor separately. Include laborHours as a short string, assumptions and priceFactors as arrays of short strings, and notes as a short string. If the repair description is too vague, still return a cautious broad estimate and state the uncertainty. Values must be non-negative numbers. Use this exact JSON shape: {"partsLow":0,"partsTypical":0,"partsHigh":0,"laborLow":0,"laborTypical":0,"laborHigh":0,"totalLow":0,"totalTypical":0,"totalHigh":0,"laborHours":"","assumptions":[],"priceFactors":[],"notes":""}. Totals should equal parts plus labor at each level. Do not include sales tax unless clearly stated in notes.`,
        },
        {
          role: 'user',
          content: JSON.stringify({
            region: 'United States',
            currency: 'USD',
            vehicle: cleanVehicleContext(vehicle),
            repairDescription,
          }),
        },
      ],
    });

    const raw = completion.choices?.[0]?.message?.content || '{}';
    const estimate = normalizeRepairEstimate(JSON.parse(raw));
    res.json({ estimate });
  } catch (error) {
    console.error('Repair estimate failed:', error?.message || error);
    res.status(502).json({ error: 'MeccaFix could not generate a repair estimate. Please try again.' });
  }
});

// ERROR HANDLING
app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
      error:
        error.code === 'LIMIT_FILE_SIZE'
          ? 'The file is too large. Maximum size is 15 MB.'
          : 'The uploaded file could not be processed.',
    });
  }

  // express.json() raises these before a route handler runs.
  // Return a client error for malformed/oversized request bodies instead of 500.
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'The request body contains invalid JSON.',
    });
  }

  if (error?.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'The request body is too large.',
    });
  }

  console.error('Unhandled server error:', error?.message || error);

  return res.status(500).json({
    error: 'An unexpected server error occurred.',
  });
});

// Importing the app in tests must not start a network listener.
if (process.env.NODE_ENV !== 'test') {
  app.listen(port, '0.0.0.0', () => {
    console.log(`MeccaFix API listening on port ${port}`);
  });
}

export {
  app,
  cleanMessages,
  isChatPayloadWithinLimits,
  cleanVehicleContext,
  cleanDiagnosisObject,
  formatDiagnosisReply,
  normalizeRepairEstimate,
};
export default app;
