// The body guide's check-in questions: the originals, and the rules every saved set must meet.
export const bodyQuestionLimits = { questions: 8, answers: 8, minAnswers: 2, text: 160, answer: 100 };

export const defaultBodyQuestions = {
  revision: 0,
  questions: [
    { id: 'duration', text: 'How long have you been noticing this?', answers: ['Under a week', '1–4 weeks', 'Longer than a month', 'Prefer not to say'] },
    { id: 'symptoms', text: 'What would you like to talk about?', answers: ['Aches or stiffness', 'A sense of tension', 'Something else / unsure'] },
    { id: 'goal', text: 'What would be most useful to you?', answers: ['Understand my options', 'Ask about a restorative session', 'Speak with a therapist first'] },
    { id: 'safety', text: 'Is there a safety concern to mention?', answers: ['Recent injury, skin concern, numbness or weakness', 'None of these', 'Unsure / prefer not to say'] },
  ],
};

const promise = /\b(?:cures?|heals?|detox\w*|guarantee\w*|(?:medically|clinically) proven)\b|\bR\s?\d{2,}\b/i;
const clean = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/** Returns { questions } ready to store, or { error, question, answer } naming the first thing to fix. */
export function checkBodyQuestions(input) {
  const limits = bodyQuestionLimits;
  if (!Array.isArray(input) || !input.length) return { error: 'Keep at least one question.' };
  if (input.length > limits.questions) return { error: `Use up to ${limits.questions} questions.` };
  const ids = new Set();
  const questions = [];
  for (const [index, item] of input.entries()) {
    const fail = (error, answer = null) => ({ error: `Question ${index + 1}: ${error}`, question: index, answer });
    const id = clean(item?.id);
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(id) || ids.has(id)) return fail('reload this page and try again.');
    ids.add(id);
    const text = clean(item.text);
    if (!text) return fail('write the question.');
    if (text.length > limits.text) return fail(`use up to ${limits.text} characters.`);
    if (promise.test(text)) return fail('questions cannot promise results or name a price.');
    const answers = Array.isArray(item.answers) ? item.answers.map(clean) : [];
    if (answers.length < limits.minAnswers) return fail(`add at least ${limits.minAnswers} answers.`);
    if (answers.length > limits.answers) return fail(`use up to ${limits.answers} answers.`);
    const seen = new Set();
    for (const [place, answer] of answers.entries()) {
      if (!answer) return fail(`write answer ${place + 1}, or remove it.`, place);
      if (answer.length > limits.answer) return fail(`answer ${place + 1} is over ${limits.answer} characters.`, place);
      if (promise.test(answer)) return fail(`answer ${place + 1} cannot promise results or name a price.`, place);
      if (seen.has(answer.toLowerCase())) return fail(`answer ${place + 1} repeats another answer.`, place);
      seen.add(answer.toLowerCase());
    }
    questions.push({ id, text, answers });
  }
  return { questions };
}

/** The saved set when it is valid, otherwise the originals, so the public form always works. */
export function bodyQuestionsFrom(saved) {
  const checked = saved && Number.isSafeInteger(saved.revision) ? checkBodyQuestions(saved.questions) : null;
  return checked?.questions ? { revision: saved.revision, questions: checked.questions } : defaultBodyQuestions;
}
