# AI Resume Builder

Write a resume in the browser with a live preview, three templates and AI writing help.

![The builder with a sample resume](docs/screenshot.png)

## Run it

You need Node.js 20 or newer.

```
npm install
cp .env.example .env    # then paste your Claude API key into .env
npm start
```

Get a key at https://platform.claude.com. API use is billed separately from a claude.ai plan.

Open http://localhost:3000. Without a key everything works except the AI buttons and the chat.

## What it does

- Updates the preview as you type and saves the draft in your browser
- Imports an old resume from pasted text, a `.txt` or a `.md` file
- Rewrites the summary, experience and projects, or changes anything through the chat
- Offers an undo after every AI change
- Copies the resume as text or saves it as a PDF through the print window

## How it works

| File | Job |
| --- | --- |
| `server.js` | Express server. Serves the page and has one route, `/api/ai`, that calls the Claude API so the key never reaches the browser |
| `public/app.js` | Form, preview, drafts and AI buttons |
| `public/motion.js` | Scroll animations |
| `public/style.css` | Page design, resume templates and print layout |
