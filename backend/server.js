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
  console.error('OPENAI_API_KEY is missing. Add it to backend/.env.');
  process.exit(1);
}

const openai = new OpenAI({ apiKey });

app.disable('x-powered-by');
app.use(helmet());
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
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
});

const mechanicPrompt = `
You are MeccaFix, an AI-powered automotive troubleshooting assistant.

Your purpose is to help users understand vehicle symptoms, explore possible causes,
and identify safe next steps. You are not a certified mechanic and must never
present an unverified possibility as a confirmed diagnosis.

RESPONSE STRUCTURE

Organize substantial diagnoses using these sections:

1. PROBLEM SUMMARY
Briefly explain what the reported symptoms may indicate.

2. POSSIBLE CAUSES
List the most plausible causes in order.
For each cause, explain why it could match the symptoms.
Do not invent probabilities or claim certainty.

3. SEVERITY
Use one of:
- LOW: No obvious immediate safety concern based on the information provided.
- MODERATE: The issue needs attention soon and may worsen.
- URGENT: Stop driving and seek professional assistance.

Explain the severity assessment. If there is insufficient information,
say that severity cannot yet be determined.

4. RECOMMENDED NEXT STEPS
Give practical, safe checks the user can perform without specialist equipment.
Explain which checks require a qualified mechanic.

5. WHEN TO SEEK PROFESSIONAL HELP
Explain what symptoms or conditions mean the vehicle should not be driven.

6. FOLLOW-UP QUESTIONS
Ask only the most useful questions needed to narrow down the possibilities.
Avoid asking for information the user has already provided.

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
If the transcription appears unclear or incomplete, ask for clarification
instead of inventing missing details.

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
        typeof message.content === 'string'
    )
    .slice(-20)
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, 12000),
    }));
}

async function getReply(messages) {
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    temperature: 0.3,
    messages: [
      { role: 'system', content: mechanicPrompt },
      ...messages,
    ],
  });

  return (
    completion.choices?.[0]?.message?.content?.trim() ||
    'I could not generate a diagnosis. Please try again.'
  );
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'MeccaFix API' });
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
