const $ = (id) => document.getElementById(id);

const form = $('resume-form');
const page = $('page');
const sections = [...page.querySelectorAll('[data-section]')];
const DRAFT_KEY = 'resumeDraft';

const SAMPLE = {
  fullName: 'Maya Torres',
  email: 'maya@example.com',
  phone: '(804) 555-0142',
  location: 'Richmond, VA',
  linkedin: 'linkedin.com/in/example',
  github: 'github.com/example',
  summary: 'Computer science student who enjoys building web tools that save people time. Comfortable working across the front end, the back end and the database.',
  experience: 'Web Lead, Robotics Club, 2025 to present\n- Rebuilt the club website so members can sign up online\n- Teach new members Git and code review\nIT Help Desk Assistant, City Library, 2024 to 2025\n- Set up laptops and fixed printer and wifi problems for visitors',
  projects: 'Shift Swap\n- Web app where coworkers trade shifts, built with Node.js and SQLite',
  education: 'BS Computer Science, State University, expected 2027',
  skills: 'JavaScript, Python, SQL, HTML, CSS, Git, Linux',
  certifications: 'CompTIA Security+'
};

/* form data */

// formdata reads every named input, so new fields work without extra code here
const readForm = () => Object.fromEntries(new FormData(form));

function fillForm(values) {
  for (const [name, value] of Object.entries(values)) {
    if (form.elements[name]) form.elements[name].value = value;
  }
  update();
}

// change the form and offer an undo, so ai can never lose what someone wrote
function changeForm(values, message) {
  const before = readForm();
  fillForm(values);
  highlightChanges(before);
  notify(message, () => fillForm(before));
}

function saveDraft() {
  // storage can be blocked in private windows. the app still works without it.
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(readForm())); } catch {}
}

function loadDraft() {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY)) || {}; } catch { return {}; }
}

/* live preview */

function update() {
  const data = readForm();
  $('page-name').textContent = data.fullName || 'Your Name';
  $('page-contact').textContent = contactLine(data) || 'Email | Phone | Location';

  for (const section of sections) {
    const text = data[section.dataset.section].trim();
    section.classList.toggle('empty', !text); // empty sections are left out when printing
    section.querySelector('div').replaceChildren(...toElements(text || section.dataset.hint));
  }
  saveDraft();
}

function contactLine({ email, phone, location, linkedin, github }) {
  return [email, phone, location, linkedin, github]
    .map((item) => item.trim().replace(/^https?:\/\/(www\.)?/, ''))
    .filter(Boolean)
    .join(' | ');
}

// lines that start with - become bullets, everything else is a normal line.
// textContent is used instead of innerHTML so typed html can never run.
function toElements(text) {
  return text.split('\n').filter((line) => line.trim()).map((line) => {
    const bullet = /^\s*[-•*]\s+/;
    const el = document.createElement('p');
    el.className = bullet.test(line) ? 'bullet' : '';
    el.textContent = line.replace(bullet, '');
    return el;
  });
}

function highlightChanges(before) {
  const after = readForm();
  for (const section of sections) {
    const name = section.dataset.section;
    section.classList.remove('changed');
    if (after[name] && after[name] !== before[name]) {
      void section.offsetWidth; // makes the browser restart the animation
      section.classList.add('changed');
    }
  }
}

function resumeText(data) {
  const body = sections
    .map((section) => [section.querySelector('h2').textContent, data[section.dataset.section].trim()])
    .filter(([, text]) => text)
    .map(([title, text]) => `${title}\n${text}`);
  return [data.fullName, contactLine(data), ...body].filter(Boolean).join('\n\n');
}

/* ai */

// sends one request to our server. returns null if it failed, after telling the user why.
async function askAI(action, prompt, button) {
  const buttons = document.querySelectorAll('.ai');
  const label = button.textContent;
  buttons.forEach((el) => { el.disabled = true; });
  button.textContent = 'Working…';

  try {
    const response = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, prompt })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data.result;
  } catch (error) {
    // a syntaxerror or typeerror means we never got a proper answer from the server
    const unreachable = error instanceof SyntaxError || error instanceof TypeError;
    notify(unreachable ? 'Could not reach the AI server. Is it running?' : error.message);
    return null;
  } finally {
    buttons.forEach((el) => { el.disabled = false; });
    button.textContent = label;
  }
}

// all the writing buttons work the same way. data-action picks the prompt, data-field the target.
document.querySelectorAll('[data-action]').forEach((button) => {
  button.addEventListener('click', async () => {
    const { action, field } = button.dataset;
    const data = readForm();
    // a summary is written from everything else. contact details aren't needed, so they aren't sent.
    const prompt = action === 'generateSummary'
      ? ['experience', 'projects', 'education', 'skills', 'certifications'].map((name) => data[name]).join('\n').trim()
      : data[field].trim();

    if (!prompt) {
      return notify(action === 'generateSummary' ? 'Fill in another section first.' : `Write something in ${field} first.`);
    }
    const result = await askAI(action, prompt, button);
    if (result) changeForm({ [field]: result }, `Updated ${field}.`);
  });
});

$('import-file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  if (file) $('import-text').value = await file.text();
});

$('import-button').addEventListener('click', async (event) => {
  const text = $('import-text').value.trim();
  if (!text) return notify('Paste your resume text first.');

  const result = await askAI('parseResume', text, event.currentTarget);
  if (!result) return;
  // only fill in what was found, so missing parts don't erase existing answers
  const found = Object.entries(result).filter(([, value]) => value);
  changeForm(Object.fromEntries(found), 'Sorted your resume into sections.');
});

$('chat').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('chat-input');
  const instruction = input.value.trim();
  if (!instruction) return;

  addMessage('you', instruction);
  const prompt = `Instruction: ${instruction}\n\nResume:\n${JSON.stringify(readForm())}`;
  const result = await askAI('editResume', prompt, event.submitter);
  if (!result) return; // the instruction stays in the box so it can be sent again

  input.value = '';
  changeForm(result, 'Updated your resume.');
  addMessage('ai', result.note || 'Done.');
});

function addMessage(who, text) {
  const el = document.createElement('p');
  el.className = who;
  el.textContent = text;
  $('chat-log').append(el);
  $('chat-log').scrollTop = $('chat-log').scrollHeight;
}

/* messages at the bottom of the screen */

let hideTimer;

function notify(message, undo) {
  const toast = $('toast');
  const button = toast.querySelector('button');
  toast.querySelector('span').textContent = message;
  button.hidden = !undo;
  button.onclick = () => { undo(); notify('Changes undone.'); };
  toast.classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => toast.classList.remove('show'), undo ? 10000 : 4000);
}

/* other buttons */

form.addEventListener('input', update);
form.addEventListener('submit', (event) => event.preventDefault()); // enter key shouldn't reload the page

$('templates').addEventListener('change', (event) => {
  page.className = `page ${event.target.value}`;
});

$('sample').addEventListener('click', () => changeForm(SAMPLE, 'Loaded a made-up sample.'));

$('clear').addEventListener('click', () => {
  const blank = Object.fromEntries(Object.keys(readForm()).map((name) => [name, '']));
  changeForm(blank, 'Cleared the form.');
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(resumeText(readForm()));
    notify('Copied to your clipboard.');
  } catch {
    notify('Your browser blocked copying.');
  }
});

$('print').addEventListener('click', () => window.print());

fillForm(loadDraft());
