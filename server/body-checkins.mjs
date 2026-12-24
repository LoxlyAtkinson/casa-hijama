import { checkBodyAreas } from '../shared/body-areas.mjs';
import { bodyQuestionsFrom, checkBodyQuestions, defaultBodyQuestions } from '../shared/body-questions.mjs';
import { HttpError, bad, email, integer, phone, requestId, string } from './api-utils.mjs';

const settingKey = 'body_questions';
const originalIds = defaultBodyQuestions.questions.map(question => question.id);

export async function ensureBodyQuestionsSchema(connection) {
  const [columns] = await connection.query("SHOW COLUMNS FROM body_checkins LIKE 'responses_json'");
  if (!columns.length) await connection.query('ALTER TABLE body_checkins ADD COLUMN responses_json TEXT NULL');
  const [areas] = await connection.query("SHOW COLUMNS FROM body_checkins LIKE 'regions_json'");
  if (!areas.length) await connection.query('ALTER TABLE body_checkins MODIFY region VARCHAR(32) NOT NULL, ADD COLUMN regions_json TEXT NULL');
}

export async function bodyQuestions(db) {
  const [[row]] = await db.execute('SELECT setting_value FROM site_settings WHERE setting_key=?', [settingKey]);
  try { return bodyQuestionsFrom(JSON.parse(row?.setting_value ?? 'null')); } catch { return defaultBodyQuestions; }
}

/** Runs inside the caller's transaction so the change and its audit entry are saved together. */
export async function saveBodyQuestions(connection, input) {
  const expected = integer(input.expectedRevision, 'Questions revision', 0, Number.MAX_SAFE_INTEGER);
  const checked = checkBodyQuestions(input.questions);
  if (checked.error) throw new HttpError(400, 'BODY_QUESTIONS_INVALID', checked.error, { question: checked.question ?? null, answer: checked.answer ?? null });
  // The row must exist before it can be locked, or two first saves could both succeed.
  await connection.execute('INSERT IGNORE INTO site_settings (setting_key,setting_value) VALUES (?,?)', [settingKey, JSON.stringify(defaultBodyQuestions)]);
  const [[row]] = await connection.execute('SELECT setting_value FROM site_settings WHERE setting_key=? FOR UPDATE', [settingKey]);
  let current = defaultBodyQuestions;
  try { current = bodyQuestionsFrom(JSON.parse(row.setting_value)); } catch { /* A damaged value is replaced below. */ }
  if (current.revision !== expected) throw new HttpError(409, 'BODY_QUESTIONS_CONFLICT', 'Someone else changed these questions. Reload this page to see their version before saving yours.');
  const next = { revision: expected + 1, questions: checked.questions };
  await connection.execute('UPDATE site_settings SET setting_value=? WHERE setting_key=?', [JSON.stringify(next), settingKey]);
  return next;
}

/** Every chosen area. Older rows hold one area only. */
export function checkinRegions(row) {
  try {
    const saved = JSON.parse(row.regions_json ?? 'null');
    if (Array.isArray(saved) && saved.length) return saved;
  } catch { /* Fall back to the single area. */ }
  return [row.region];
}

/** Each answer with the wording the visitor saw. Older rows used the original four questions. */
export function checkinResponses(row) {
  try {
    const saved = JSON.parse(row.responses_json ?? 'null');
    if (Array.isArray(saved)) return saved;
  } catch { /* Fall back to the original columns. */ }
  return defaultBodyQuestions.questions.map(({ id, text }) => ({ id, question: text, answer: row[id] }));
}

const submittedResponses = answers => Object.entries(answers).map(([id, answer]) => ({ id, answer }));

function checkinResult(row, submitted) {
  const answered = responses => JSON.stringify(responses.map(({ id, answer }) => [id, answer]).sort(([a], [b]) => a.localeCompare(b)));
  const changesNotSaved = checkinRegions(row).join() !== submitted.regions.join()
    || answered(checkinResponses(row)) !== answered(submitted.responses)
    || row.first_name !== submitted.firstName || row.surname !== submitted.surname
    || row.email !== submitted.email || row.phone !== submitted.phone;
  return { id: row.id, reference: row.reference, status: row.status, repeated: true, changesNotSaved };
}

export async function createBodyCheckin(db, input) {
  if (input.consentHealth !== true) throw bad('Please agree to Casa Hijama storing these health-related answers to discuss your enquiry.');
  // A page opened before this change still sends one area as "region".
  const regions = checkBodyAreas(input.regions ?? [input.region]);
  if (!regions) throw bad('Choose at least one valid body area.');
  const firstName = string(input.firstName, 'First name', 100);
  const surname = string(input.surname, 'Surname', 100);
  const contactEmail = email(input.email, true);
  const contactPhone = phone(input.phone);
  const uniqueRequest = requestId(input.requestId);
  if (!input.answers || typeof input.answers !== 'object' || Array.isArray(input.answers)) throw bad('Answer every question.');
  if (uniqueRequest) {
    const [existing] = await db.execute('SELECT id, reference, status, region, regions_json, duration, symptoms, goal, safety, responses_json, first_name, surname, email, phone FROM body_checkins WHERE request_id = ?', [uniqueRequest]);
    if (existing.length) return checkinResult(existing[0], { regions, responses: submittedResponses(input.answers), firstName, surname, email: contactEmail, phone: contactPhone });
  }
  const live = await bodyQuestions(db);
  if (input.questionsRevision !== undefined && input.questionsRevision !== live.revision) {
    throw new HttpError(409, 'BODY_QUESTIONS_CHANGED', 'Casa Hijama has just updated these questions. Please answer them again.');
  }
  const responses = live.questions.map(({ id, text, answers }) => {
    const answer = string(input.answers[id], 'Answer', 100);
    if (!answers.includes(answer)) throw bad(`Choose one of the listed answers for “${text}”`);
    return { id, question: text, answer };
  });
  const original = Object.fromEntries(responses.map(({ id, answer }) => [id, answer]));
  const connection = await db.getConnection();
  let inTransaction = false;
  try {
    await connection.beginTransaction();
    inTransaction = true;
    const [created] = await connection.execute(`INSERT INTO body_checkins
      (request_id,region,regions_json,duration,symptoms,goal,safety,first_name,surname,email,phone,responses_json)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [uniqueRequest, regions[0], JSON.stringify(regions), ...originalIds.map((id, i) => (original[id] ?? '').slice(0, [40, 60, 60, 100][i])), firstName, surname, contactEmail, contactPhone, JSON.stringify(responses)]);
    const reference = `CHC-${String(created.insertId).padStart(6, '0')}`;
    await connection.execute('UPDATE body_checkins SET reference = ? WHERE id = ?', [reference, created.insertId]);
    await connection.commit();
    inTransaction = false;
    return { id: created.insertId, reference, status: 'NEW', repeated: false, changesNotSaved: false };
  } catch (error) {
    if (inTransaction) await connection.rollback();
    if (uniqueRequest && error.code === 'ER_DUP_ENTRY') {
      const [existing] = await db.execute('SELECT id, reference, status, region, regions_json, duration, symptoms, goal, safety, responses_json, first_name, surname, email, phone FROM body_checkins WHERE request_id = ?', [uniqueRequest]);
      if (existing.length) return checkinResult(existing[0], { regions, responses: submittedResponses(input.answers), firstName, surname, email: contactEmail, phone: contactPhone });
    }
    throw error;
  } finally { connection.release(); }
}
