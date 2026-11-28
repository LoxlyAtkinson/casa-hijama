import { bad, email, phone, requestId, string } from './api-utils.mjs';

const regions = new Set(['neck', 'upper_back', 'lower_back']);
const answerOptions = {
  duration: new Set(['Under a week', '1–4 weeks', 'Longer than a month', 'Prefer not to say']),
  symptoms: new Set(['Aches or stiffness', 'A sense of tension', 'Something else / unsure']),
  goal: new Set(['Understand my options', 'Ask about a restorative session', 'Speak with a therapist first']),
  safety: new Set(['Recent injury, skin concern, numbness or weakness', 'None of these', 'Unsure / prefer not to say']),
};

function checkinResult(row, submitted) {
  const changesNotSaved = row.region !== submitted.region
    || Object.entries(submitted.answers).some(([key, value]) => row[key] !== value)
    || row.first_name !== submitted.firstName || row.surname !== submitted.surname
    || row.email !== submitted.email || row.phone !== submitted.phone;
  return { id: row.id, reference: row.reference, status: row.status, repeated: true, changesNotSaved };
}

export async function createBodyCheckin(db, input) {
  if (input.consentHealth !== true) throw bad('Please agree to Casa Hijama storing these health-related answers to discuss your enquiry.');
  const region = string(input.region, 'Body area', 32);
  if (!regions.has(region)) throw bad('Choose a valid body area.');
  if (!input.answers || typeof input.answers !== 'object' || Array.isArray(input.answers)) throw bad('Answer all four questions.');
  const answers = {};
  for (const [key, options] of Object.entries(answerOptions)) {
    const answer = string(input.answers[key], key, 100);
    if (!options.has(answer)) throw bad(`Choose a valid ${key} answer.`);
    answers[key] = answer;
  }
  const firstName = string(input.firstName, 'First name', 100);
  const surname = string(input.surname, 'Surname', 100);
  const contactEmail = email(input.email, true);
  const contactPhone = phone(input.phone);
  const uniqueRequest = requestId(input.requestId);
  if (uniqueRequest) {
    const [existing] = await db.execute('SELECT id, reference, status, region, duration, symptoms, goal, safety, first_name, surname, email, phone FROM body_checkins WHERE request_id = ?', [uniqueRequest]);
    if (existing.length) return checkinResult(existing[0], { region, answers, firstName, surname, email: contactEmail, phone: contactPhone });
  }
  const connection = await db.getConnection();
  let inTransaction = false;
  try {
    await connection.beginTransaction();
    inTransaction = true;
    const [created] = await connection.execute(`INSERT INTO body_checkins
      (request_id,region,duration,symptoms,goal,safety,first_name,surname,email,phone)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [uniqueRequest, region, answers.duration, answers.symptoms, answers.goal, answers.safety, firstName, surname, contactEmail, contactPhone]);
    const reference = `CHC-${String(created.insertId).padStart(6, '0')}`;
    await connection.execute('UPDATE body_checkins SET reference = ? WHERE id = ?', [reference, created.insertId]);
    await connection.commit();
    inTransaction = false;
    return { id: created.insertId, reference, status: 'NEW', repeated: false, changesNotSaved: false };
  } catch (error) {
    if (inTransaction) await connection.rollback();
    if (uniqueRequest && error.code === 'ER_DUP_ENTRY') {
      const [existing] = await db.execute('SELECT id, reference, status, region, duration, symptoms, goal, safety, first_name, surname, email, phone FROM body_checkins WHERE request_id = ?', [uniqueRequest]);
      if (existing.length) return checkinResult(existing[0], { region, answers, firstName, surname, email: contactEmail, phone: contactPhone });
    }
    throw error;
  } finally { connection.release(); }
}
