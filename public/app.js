const formFields = [
	'fullName',
	'email',
	'phone',
	'location',
	'linkedin',
	'github',
	'summary',
	'education',
	'experience',
	'projects',
	'skills',
	'certifications'
];

const state = {
	template: 'professional'
};

const preview = document.getElementById('resume-preview');
const saveDraftButton = document.getElementById('save-draft');
const loadDraftButton = document.getElementById('load-draft');
const copyResumeButton = document.getElementById('copy-resume');
const downloadPdfButton = document.getElementById('download-pdf');

const aiButtons = {
	generateSummary: document.getElementById('generate-summary'),
	professionalTone: document.getElementById('professional-tone'),
	improveExperience: document.getElementById('improve-experience'),
	createProject: document.getElementById('create-project')
};

// Import + chat elements
const resumeFileInput = document.getElementById('resume-file');
const importedResume = document.getElementById('importedResume');
const parseResumeButton = document.getElementById('parse-resume');
const chatLog = document.getElementById('chat-log');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');

const fields = formFields.reduce((acc, id) => {
	acc[id] = document.getElementById(id);
	return acc;
}, {});

const templateSelect = document.getElementById('template-select');

formFields.forEach((fieldId) => {
	const element = fields[fieldId];
	element.addEventListener('input', renderPreview);
});

// File upload -> read text (supports plain text and markdown). PDFs won't be parsed client-side.
resumeFileInput?.addEventListener('change', (e) => {
	const file = e.target.files && e.target.files[0];
	if (!file) return;
	const reader = new FileReader();
	reader.onload = () => {
		importedResume.value = reader.result || '';
	};
	if (file.type === 'application/pdf') {
		// For now, PDFs are kept as binary; prompt user to copy text or use a .txt/.md upload.
		importedResume.value = 'PDF upload detected. Please copy-paste resume text into this box for best results.';
	} else {
		reader.readAsText(file);
	}
});

parseResumeButton?.addEventListener('click', async () => {
	const text = importedResume.value.trim();
	if (!text) return alert('Paste or upload your resume text first.');
	const result = await requestAI('parseResume', text);
	if (!result) return;

	// Try to parse JSON output from the model
	try {
		const parsed = JSON.parse(result);
		// Map parsed fields to form fields
		formFields.forEach((fieldId) => {
			if (parsed[fieldId]) fields[fieldId].value = Array.isArray(parsed[fieldId]) ? parsed[fieldId].join('\n') : parsed[fieldId];
		});
		renderPreview();
		alert('Parsed resume and populated fields where possible.');
	} catch (err) {
		// If not JSON, just place returned text into the summary for manual review
		fields.summary.value = result;
		renderPreview();
		alert('Could not parse structured output; placed AI response in Summary.');
	}
});

templateSelect.addEventListener('change', (event) => {
	state.template = event.target.value;
	updateTemplateClass();
});

aiButtons.generateSummary.addEventListener('click', () => {
	const prompt = buildSummaryPrompt();
	requestAI('generateSummary', prompt).then((result) => {
		if (result) {
			fields.summary.value = result;
			renderPreview();
		}
	});
});

aiButtons.professionalTone.addEventListener('click', () => {
	const prompt = fields.summary.value.trim() || buildSummaryPrompt();
	requestAI('professionalTone', prompt).then((result) => {
		if (result) {
			fields.summary.value = result;
			renderPreview();
		}
	});
});

aiButtons.improveExperience.addEventListener('click', () => {
	const prompt = fields.experience.value.trim();
	if (!prompt) return alert('Add an experience bullet or paragraph first.');
	requestAI('improveExperience', prompt).then((result) => {
		if (result) {
			fields.experience.value = result;
			renderPreview();
		}
	});
});

aiButtons.createProject.addEventListener('click', () => {
	const prompt = fields.projects.value.trim();
	if (!prompt) return alert('Add a project entry first.');
	requestAI('createProjectDescription', prompt).then((result) => {
		if (result) {
			fields.projects.value = result;
			renderPreview();
		}
	});
});

// Chat editor: send freeform instructions + current resume text
chatSend?.addEventListener('click', async () => {
	const instruction = chatInput.value.trim();
	if (!instruction) return;
	appendChat('User', instruction);
	chatInput.value = '';

	const payload = `Instruction: ${instruction}\n\nCurrent Resume:\n${getPreviewText()}`;
	const result = await requestAI('editResume', payload);
	if (!result) return;

	// Attempt to parse JSON { updated_text, fields }
	try {
		const parsed = JSON.parse(result);
		if (parsed.fields) {
			formFields.forEach((fieldId) => {
				if (parsed.fields[fieldId]) fields[fieldId].value = Array.isArray(parsed.fields[fieldId]) ? parsed.fields[fieldId].join('\n') : parsed.fields[fieldId];
			});
			renderPreview();
		}
		if (parsed.updated_text) {
			appendChat('Assistant', parsed.updated_text);
		} else {
			appendChat('Assistant', result);
		}
	} catch (err) {
		appendChat('Assistant', result);
		// If model returned plain resume text, try to place into summary for manual review
		fields.summary.value = result;
		renderPreview();
	}
});

function appendChat(role, text) {
	const el = document.createElement('div');
	el.className = 'chat-message';
	el.innerHTML = `<strong>${role}:</strong> <div>${escapeHtml(text).replace(/\n/g, '<br/>')}</div>`;
	chatLog.appendChild(el);
	chatLog.scrollTop = chatLog.scrollHeight;
}

saveDraftButton.addEventListener('click', () => {
	const draft = getFormData();
	localStorage.setItem('resumeDraft', JSON.stringify(draft));
	alert('Draft saved locally.');
});

loadDraftButton.addEventListener('click', () => {
	const draft = localStorage.getItem('resumeDraft');
	if (!draft) {
		return alert('No saved draft found.');
	}

	const data = JSON.parse(draft);
	formFields.forEach((fieldId) => {
		fields[fieldId].value = data[fieldId] || '';
	});
	renderPreview();
	alert('Draft loaded.');
});

copyResumeButton.addEventListener('click', async () => {
	try {
		await navigator.clipboard.writeText(getPreviewText());
		alert('Resume text copied to clipboard.');
	} catch (error) {
		alert('Clipboard copy failed.');
	}
});

downloadPdfButton.addEventListener('click', () => {
	window.print();
});

function buildSummaryPrompt() {
	return `Full Name: ${fields.fullName.value}
Email: ${fields.email.value}
Phone: ${fields.phone.value}
Location: ${fields.location.value}
LinkedIn: ${fields.linkedin.value}
GitHub: ${fields.github.value}
Education: ${fields.education.value}
Experience: ${fields.experience.value}
Projects: ${fields.projects.value}
Skills: ${fields.skills.value}
Certifications: ${fields.certifications.value}`;
}

async function requestAI(action, prompt) {
	setButtonsDisabled(true);

	try {
		const response = await fetch('/api/ai', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action, prompt })
		});

		const data = await response.json();
		if (!response.ok) {
			alert(data.error || 'AI request failed.');
			return '';
		}

		return data.result;
	} catch (error) {
		alert('AI request failed. Please try again later.');
		return '';
	} finally {
		setButtonsDisabled(false);
	}
}

function setButtonsDisabled(disabled) {
	Object.values(aiButtons).forEach((button) => {
		button.disabled = disabled;
	});
	saveDraftButton.disabled = disabled;
	loadDraftButton.disabled = disabled;
	copyResumeButton.disabled = disabled;
	downloadPdfButton.disabled = disabled;
}

function renderPreview() {
	updateTemplateClass();

	document.getElementById('preview-name').textContent = fields.fullName.value || 'Your Name';

	const metaParts = [fields.email.value, fields.phone.value, fields.location.value]
		.filter(Boolean);
	document.getElementById('preview-meta').textContent = metaParts.length ? metaParts.join(' | ') : 'Email | Phone | Location';

	updateSection('preview-summary', fields.summary.value, 'Start typing your professional summary to see it live.');
	updateSection('preview-education', fields.education.value, 'Add your education history.');
	updateSection('preview-experience', fields.experience.value, 'Add your work experience details.');
	updateSection('preview-projects', fields.projects.value, 'Describe your projects here.');
	updateSection('preview-skills', fields.skills.value, 'List your key skills.');
	updateSection('preview-certifications', fields.certifications.value, 'List certifications and awards.');
}

function updateSection(id, text, fallback) {
	const section = document.getElementById(id);
	const title = section.querySelector('h3')?.textContent || '';
	section.innerHTML = `<h3>${title}</h3>${formatTextAsHtml(text, fallback)}`;
}

function formatTextAsHtml(text, fallback) {
	if (!text.trim()) {
		return `<p class="muted">${fallback}</p>`;
	}

	const lines = text.split(/\r?\n/).filter((line) => line.trim());
	if (lines.length > 1) {
		return `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
	}

	return `<p>${escapeHtml(text)}</p>`;
}

function escapeHtml(value) {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function getFormData() {
	return formFields.reduce((acc, fieldId) => {
		acc[fieldId] = fields[fieldId].value;
		return acc;
	}, {});
}

function getPreviewText() {
	return [
		fields.fullName.value,
		fields.email.value,
		fields.phone.value,
		fields.location.value,
		fields.linkedin.value,
		fields.github.value,
		'Summary:',
		fields.summary.value,
		'Education:',
		fields.education.value,
		'Experience:',
		fields.experience.value,
		'Projects:',
		fields.projects.value,
		'Skills:',
		fields.skills.value,
		'Certifications:',
		fields.certifications.value
	]
		.filter(Boolean)
		.join('\n\n');
}

function updateTemplateClass() {
	preview.className = `resume-preview template-${state.template}`;
}

renderPreview();
