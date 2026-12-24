require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const port = process.env.PORT || 3000;
const apiKey = process.env.ANTHROPIC_API_KEY;

// claude-haiku-5-5 is a cheaper choice that works here too
const MODEL = 'claude-opus-5-6';

// without a key the rest of the app still works, just not the ai buttons
const claude = apiKey ? new Anthropic({ apiKey }) : null;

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

// this schema makes claude return exactly these keys, so the browser never has to guess.
// "note" is the short reply shown in the chat.
const keys = [...FIELDS, 'note'];
const RESUME_FORMAT = {
  type: 'json_schema',
  schema: {
    type: 'object',
    properties: Object.fromEntries(keys.map((key) => [key, { type: 'string' }])),
    required: keys,
    additionalProperties: false
  }
};

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// the browser calls this route instead of claude directly, which keeps the api key on the server
app.post('/api/ai', async (req, res) => {
  const { action, prompt } = req.body || {};

  if (!Object.hasOwn(PROMPTS, action)) {
    return res.status(400).json({ error: 'Unknown AI action.' });
  }
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'Add some text first.' });
  }
  if (!claude) {
    return res.status(503).json({ error: 'AI is off. Add ANTHROPIC_API_KEY to .env and restart the server.' });
  }

  const wantsJson = JSON_ACTIONS.includes(action);

  try {
    const reply = await claude.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `${PROMPTS[action]}\n\n${prompt}` }],
      output_config: {
        effort: 'low', // short rewrites don't need much thinking time
        ...(wantsJson && { format: RESUME_FORMAT })
      },
      // if the model declines a harmless request by mistake, claude retries it on another model
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default'
    });

    // anything other than end_turn means the answer was refused or cut off
    if (reply.stop_reason !== 'end_turn') throw new Error(`stopped early: ${reply.stop_reason}`);

    // the reply can also hold thinking blocks, so pick out the text
    const text = reply.content.filter((block) => block.type === 'text').map((block) => block.text).join('').trim();
    res.json({ result: wantsJson ? JSON.parse(text) : text });
  } catch (error) {
    // log the details here, but don't show them to the visitor
    console.error('ai request failed:', error.message);
    res.status(502).json({ error: 'The AI request failed. Check the server log.' });
  }
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
  if (!claude) console.log('No ANTHROPIC_API_KEY found, so the AI buttons are off. See README.md.');
});
