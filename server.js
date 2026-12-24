require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const { OpenAI } = require('openai');

const app = express();
const port = process.env.PORT || 3000;
const apiKey = process.env.OPENAI_API_KEY;

// the openai client throws when the key is missing, so only create it when we have one.
// without a key the rest of the app still works, just not the ai buttons.
const openai = apiKey ? new OpenAI({ apiKey }) : null;

const SYSTEM_PROMPT = `You are a resume editor. Be concise and professional.
Only use facts the user gives you. Never invent numbers, employers, dates or skills.
Reply with resume text only, in plain text without markdown headings or bold.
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

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// the browser calls this route instead of openai directly, which keeps the api key on the server
app.post('/api/ai', async (req, res) => {
  const { action, prompt } = req.body || {};

  if (!Object.hasOwn(PROMPTS, action)) {
    return res.status(400).json({ error: 'Unknown AI action.' });
  }
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'Add some text first.' });
  }
  if (!openai) {
    return res.status(503).json({ error: 'AI is off. Add OPENAI_API_KEY to .env and restart the server.' });
  }

  const wantsJson = JSON_ACTIONS.includes(action);

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-6-luna',
      reasoning_effort: 'none', // short rewrites don't need extra thinking time
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `${PROMPTS[action]}\n\n${prompt}` }
      ],
      ...(wantsJson && { response_format: RESUME_FORMAT })
    });

    const text = completion.choices[0].message.content.trim();
    res.json({ result: wantsJson ? JSON.parse(text) : text });
  } catch (error) {
    // log the details here, but don't show them to the visitor
    console.error('ai request failed:', error.message);
    res.status(502).json({ error: 'The AI request failed. Check the server log.' });
  }
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
  if (!openai) console.log('No OPENAI_API_KEY found, so the AI buttons are off. See README.md.');
});
