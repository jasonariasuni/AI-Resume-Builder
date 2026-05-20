require('dotenv').config();
const express = require('express');
const path = require('path');
const { OpenAI } = require('openai');

const app = express();
const port = process.env.PORT || 3000;
const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey || apiKey === 'your_api_key_here') {
  console.warn('OPENAI_API_KEY is missing or still the placeholder. Set it in .env before starting.');
}

const openai = new OpenAI({ apiKey });

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

app.post('/api/ai', async (req, res) => {
  const { action, prompt } = req.body || {};

  if (!apiKey) {
    return res.status(500).json({ error: 'OpenAI API key not configured.' });
  }

  const userPrompt = buildPrompt(action, prompt || '');

  if (!userPrompt) {
    return res.status(400).json({ error: 'Unknown AI action.' });
  }

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: [
        {
          role: 'system',
          content: 'You are a helpful resume assistant that rewrites and improves resume text.'
        },
        {
          role: 'user',
          content: userPrompt
        }
      ],
      temperature: 0.8,
      max_tokens: 250
    });

    const result = completion.choices && completion.choices[0] && completion.choices[0].message
      ? (completion.choices[0].message.content || '').trim()
      : '';

    res.json({ result });
  } catch (error) {
    console.error('AI request failed:', error && error.message ? error.message : error);
    res.status(500).json({ error: 'AI request failed. Check server logs for details.' });
  }
});

function buildPrompt(action, prompt) {
  switch (action) {
    case 'generateSummary':
      return `Write a strong resume summary using the information below. Use a professional tone and keep it concise.\n\n${prompt}`;

    case 'improveExperience':
      return `Improve this resume experience bullet to make it more results-oriented and professional. Keep it short, clear, and suitable for a resume.\n\n${prompt}`;

    case 'createProjectDescription':
      return `Write a polished project description for a resume. Include the goal, your role, and the main technologies used.\n\n${prompt}`;

    case 'professionalTone':
      return `Rewrite the following text in a more professional resume tone while retaining the same meaning.\n\n${prompt}`;
    case 'parseResume':
      return `Extract the following fields from the resume text provided. Return a JSON object with these keys: fullName, email, phone, location, linkedin, github, summary, education (as an array of lines), experience (as an array of lines), projects (as an array), skills (as an array), certifications (as an array). If a field is not present, return an empty string or empty array for that key. Resume text:\n\n${prompt}`;
    case 'editResume':
      return `You are a resume editor. The user will provide an instruction and the current resume text. Apply the instruction to the resume and return a JSON object with two keys: \"updated_text\" (the full updated resume text), and \"fields\" (an object with the same field keys as in parseResume containing updated values). Do not include any extra commentary. Instruction + resume:\n\n${prompt}`;

    default:
      return null;
  }
}

app.get(/.*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});