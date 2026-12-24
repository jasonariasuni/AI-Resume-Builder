require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const Groq = require('groq-sdk');

const app = express();
const port = process.env.PORT || 3000;
const apiKey = process.env.GROQ_API_KEY;

// an open model that groq hosts, included in its free plan
const MODEL = 'openai/gpt-oss-120b';

// without a key the rest of the app still works, just not the ai buttons.
// retries are off because each one would use up part of the free daily limit.
const groq = apiKey ? new Groq({ apiKey, maxRetries: 0 }) : null;

const SYSTEM_PROMPT = `You are a resume editor. Be concise and professional.
Only use facts the user gives you. Never invent numbers, employers, dates or skills.
Reply with resume text only, in plain text with normal keyboard characters, no markdown headings or bold.
Put each role, school or project on its own line and start its bullet points with "- ".`;

// each ai button in the browser sends one of these action names
const PROMPTS = {
  generateSummary: 'Write a two or three sentence resume summary from this information.',
  professionalTone: 'Rewrite this in a more professional tone. Keep the meaning.',
  improveExperience: 'Make this experience section clearer and more results-oriented. Keep every role.',
  createProjectDescription: 'Turn this into a project description with the goal, my role and the technologies used.',
  parseResume: 'Sort this resume text into the matching fields. Use an empty string for anything missing.',
  editResume: 'Apply the instruction to the resume. Return every field, including the ones you did not change.'
};

// these two actions fill in the whole form, so they need json instead of plain text
const JSON_ACTIONS = ['parseResume', 'editResume'];

const FIELDS = [
  'fullName', 'email', 'phone', 'location', 'linkedin', 'github',
  'summary', 'education', 'experience', 'projects', 'skills', 'certifications'
];

// a strict schema makes the model return exactly these keys, so the browser never has to guess.
// "note" is the short reply shown in the chat.
const keys = [...FIELDS, 'note'];
const RESUME_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'resume',
    strict: true,
    schema: {
      type: 'object',
      properties: Object.fromEntries(keys.map((key) => [key, { type: 'string' }])),
      required: keys,
      additionalProperties: false
    }
  }
};

// turn a groq error into something useful for the person using the app
function explainError(error) {
  if (error.status === 429) {
    const seconds = Number(error.headers?.get('retry-after')) || 60;
    const wait = seconds < 90 ? `${Math.ceil(seconds)} seconds` : `${Math.ceil(seconds / 60)} minutes`;
    return { status: 429, message: `The free AI limit is used up for now. Try again in about ${wait}.` };
  }
  if (error.status === 413) {
    return { status: 413, message: 'That is too much text for the free AI plan. Try a shorter piece.' };
  }
  return { status: 502, message: 'The AI request failed. Check the server log.' };
}

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// the browser calls this route instead of groq directly, which keeps the api key on the server
app.post('/api/ai', async (req, res) => {
  const { action, prompt } = req.body || {};

  if (!Object.hasOwn(PROMPTS, action)) {
    return res.status(400).json({ error: 'Unknown AI action.' });
  }
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'Add some text first.' });
  }
  if (!groq) {
    return res.status(503).json({ error: 'AI is off. Add GROQ_API_KEY to .env and restart the server.' });
  }

  const wantsJson = JSON_ACTIONS.includes(action);

  try {
    const completion = await groq.chat.completions.create({
      model: MODEL,
      reasoning_effort: 'low', // short rewrites don't need much thinking time
      max_completion_tokens: 4000, // enough for a full resume, but under the free limit of 8000 a minute
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `${PROMPTS[action]}\n\n${prompt}` }
      ],
      ...(wantsJson && { response_format: RESUME_FORMAT })
    });

    const [choice] = completion.choices;
    // anything other than stop means the answer was cut off
    if (choice.finish_reason !== 'stop') throw new Error(`stopped early: ${choice.finish_reason}`);

    const text = choice.message.content.trim();
    res.json({ result: wantsJson ? JSON.parse(text) : text });
  } catch (error) {
    // log the details here, but don't show them to the visitor
    console.error('ai request failed:', error.message);
    const { status, message } = explainError(error);
    res.status(status).json({ error: message });
  }
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
  if (!groq) console.log('No GROQ_API_KEY found, so the AI buttons are off. See README.md.');
});
