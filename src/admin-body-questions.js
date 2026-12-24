import './admin-body-questions.css';
import { bodyQuestionLimits as limits, checkBodyQuestions } from '../shared/body-questions.mjs';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

export async function mountBodyQuestions(root, api, shell) {
  let saved = await api('/api/admin/body-questions');
  let questions = structuredClone(saved.questions);
  const changed = () => JSON.stringify(questions) !== JSON.stringify(saved.questions);

  shell(`<section class="admin-page-heading"><div><span class="admin-kicker">3D BODY GUIDE</span><h1>Body guide questions.</h1><p>Visitors answer these after choosing a body area on the Home page. Their answers arrive in Body check-ins.</p></div><a class="admin-outline" href="/#body-guide" target="_blank" rel="noopener">See it on the website ↗</a></section>
    <form class="body-questions" novalidate><ol class="body-questions-list"></ol><button class="admin-outline body-questions-add" type="button" data-question-action="add">Add a question</button>
    <div class="body-questions-save"><p class="body-questions-feedback" role="status" aria-live="polite" tabindex="-1"></p><button class="admin-primary" type="submit">Save and publish</button></div></form>`);
  const form = root.querySelector('.body-questions');
  const list = form.querySelector('.body-questions-list');
  const feedback = form.querySelector('.body-questions-feedback');
  const save = form.querySelector('[type="submit"]');
  const say = (message, type = '') => { feedback.textContent = message; feedback.dataset.type = type; };
  const refresh = () => {
    save.disabled = !changed();
    form.querySelector('[data-question-action="add"]').disabled = questions.length >= limits.questions;
    if (feedback.dataset.type !== 'error') say(changed() ? 'You have changes that visitors cannot see yet.' : feedback.dataset.type === 'saved' ? feedback.textContent : 'Everything here is live on the website.', changed() ? '' : feedback.dataset.type);
  };

  function draw(focus) {
    list.innerHTML = questions.map((question, index) => `<li class="admin-panel body-question"><fieldset><legend>Question ${index + 1}</legend>
      <div class="body-question-tools"><button type="button" data-question-action="up" data-index="${index}" ${index ? '' : 'disabled'} aria-label="Move question ${index + 1} up">↑</button><button type="button" data-question-action="down" data-index="${index}" ${index < questions.length - 1 ? '' : 'disabled'} aria-label="Move question ${index + 1} down">↓</button><button type="button" data-question-action="remove" data-index="${index}" ${questions.length > 1 ? '' : 'disabled'} aria-label="Remove question ${index + 1}">Remove</button></div>
      <label class="body-question-text">What to ask<input data-question="${index}" maxlength="${limits.text}" value="${escapeHtml(question.text)}"></label>
      <div class="body-question-answers"><span id="answers-${index}">Answers to choose from</span><ul aria-labelledby="answers-${index}">${question.answers.map((answer, place) => `<li><input data-question="${index}" data-answer="${place}" maxlength="${limits.answer}" value="${escapeHtml(answer)}" aria-label="Question ${index + 1}, answer ${place + 1}"><button type="button" data-question-action="remove-answer" data-index="${index}" data-place="${place}" ${question.answers.length > limits.minAnswers ? '' : 'disabled'} aria-label="Remove answer ${place + 1} from question ${index + 1}">×</button></li>`).join('')}</ul>
      <button class="body-question-add-answer" type="button" data-question-action="add-answer" data-index="${index}" ${question.answers.length < limits.answers ? '' : 'disabled'}>+ Add an answer</button></div></fieldset></li>`).join('');
    if (focus) list.querySelector(focus)?.focus();
    refresh();
  }

  form.addEventListener('input', event => {
    const { question, answer } = event.target.dataset;
    if (question === undefined) return;
    if (answer === undefined) questions[question].text = event.target.value;
    else questions[question].answers[answer] = event.target.value;
    event.target.removeAttribute('aria-invalid');
    say('');
    refresh();
  });

  form.addEventListener('click', event => {
    const button = event.target.closest('[data-question-action]');
    if (!button) return;
    const index = Number(button.dataset.index);
    const move = to => { questions.splice(to, 0, ...questions.splice(index, 1)); draw(`[data-question="${to}"]`); };
    say('');
    if (button.dataset.questionAction === 'up') move(index - 1);
    else if (button.dataset.questionAction === 'down') move(index + 1);
    else if (button.dataset.questionAction === 'add') {
      questions.push({ id: `q_${crypto.randomUUID().slice(0, 8)}`, text: '', answers: ['Yes', 'No', 'Prefer not to say'] });
      draw(`[data-question="${questions.length - 1}"]`);
    } else if (button.dataset.questionAction === 'remove') {
      questions.splice(index, 1);
      draw(`[data-question="${Math.min(index, questions.length - 1)}"]`);
      say(`Question ${index + 1} removed. It stays on the website until you save.`);
    } else if (button.dataset.questionAction === 'add-answer') {
      questions[index].answers.push('');
      draw(`[data-question="${index}"][data-answer="${questions[index].answers.length - 1}"]`);
    } else if (button.dataset.questionAction === 'remove-answer') {
      const place = Number(button.dataset.place);
      questions[index].answers.splice(place, 1);
      draw(`[data-question="${index}"][data-answer="${Math.min(place, questions[index].answers.length - 1)}"]`);
    }
  });

  const showError = (message, question, answer) => {
    say(message, 'error');
    const field = question == null ? null : list.querySelector(answer == null ? `[data-question="${question}"]:not([data-answer])` : `[data-question="${question}"][data-answer="${answer}"]`);
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); } else feedback.focus();
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const checked = checkBodyQuestions(questions);
    if (checked.error) return showError(checked.error, checked.question, checked.answer);
    form.inert = true;
    save.textContent = 'Saving…';
    let failure;
    try {
      saved = await api('/api/admin/body-questions', { method: 'PATCH', body: JSON.stringify({ expectedRevision: saved.revision, questions: checked.questions }) });
      questions = structuredClone(saved.questions);
      say('Saved. Visitors see these questions now.', 'saved');
    } catch (error) { failure = error; }
    form.inert = false;
    save.textContent = 'Save and publish';
    if (!failure) { draw(); feedback.focus(); }
    else showError(failure instanceof TypeError ? 'Casa cannot tell whether this was saved. Check your connection, then reload this page to see what visitors see now.' : failure.message, failure.details?.question, failure.details?.answer);
  });

  draw();
}
