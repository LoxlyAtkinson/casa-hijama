import { HttpError, bad, email, phone, requestId, string } from './api-utils.mjs';
import { bodyAreas, checkBodyAreas } from '../shared/body-areas.mjs';

const regions = new Set(bodyAreas.map(area => area.id));
const answerOptions = {
  duration: new Set(['Under a week', '1–4 weeks', 'Longer than a month', 'Prefer not to say']),
  symptoms: new Set(['Aches or stiffness', 'A sense of tension', 'Something else / unsure']),
  goal: new Set(['Understand my options', 'Ask about a restorative session', 'Speak with a therapist first']),
  safety: new Set(['Recent injury, skin concern, numbness or weakness', 'None of these', 'Unsure / prefer not to say']),
};

function checkinResult(row, submitted) {
  const changesNotSaved = row.region !== submitted.region
    || JSON.stringify(typeof row.selected_regions_json === 'string' ? JSON.parse(row.selected_regions_json) : row.selected_regions_json || [row.region]) !== JSON.stringify(submitted.regions)
    || Object.entries(submitted.answers).some(([key, value]) => row[key] !== value)
    || row.first_name !== submitted.firstName || row.surname !== submitted.surname
    || row.email !== submitted.email || row.phone !== submitted.phone;
  return { id: row.id, reference: row.reference, status: row.status, repeated: true, changesNotSaved };
}

export async function createBodyCheckin(db, input) {
  if (input.consentHealth !== true) throw bad('Please agree to Casa Hijama storing these health-related answers to discuss your enquiry.');
  const region = string(input.region, 'Body area', 32);
  if (!regions.has(region)) throw bad('Choose a valid body area.');
  const selectedRegions = input.regions == null ? [region] : input.regions;
  if (!Array.isArray(selectedRegions) || selectedRegions.length < 1 || selectedRegions.length > bodyAreas.length
    || new Set(selectedRegions).size !== selectedRegions.length || !selectedRegions.every(area => regions.has(area))
    || !selectedRegions.includes(region)) throw bad('Choose valid body areas.');
  const selectedRegionsOrdered = checkBodyAreas(selectedRegions);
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
    const [existing] = await db.execute('SELECT id, reference, status, region, selected_regions_json, duration, symptoms, goal, safety, first_name, surname, email, phone FROM body_checkins WHERE request_id = ?', [uniqueRequest]);
    if (existing.length) return checkinResult(existing[0], { region, regions: selectedRegionsOrdered, answers, firstName, surname, email: contactEmail, phone: contactPhone });
  }
  const connection = await db.getConnection();
  let inTransaction = false;
  try {
    await connection.beginTransaction();
    inTransaction = true;
    const [created] = await connection.execute(`INSERT INTO body_checkins
      (request_id,region,selected_regions_json,duration,symptoms,goal,safety,first_name,surname,email,phone)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [uniqueRequest, region, JSON.stringify(selectedRegionsOrdered), answers.duration, answers.symptoms, answers.goal, answers.safety, firstName, surname, contactEmail, contactPhone]);
    const reference = `CHC-${String(created.insertId).padStart(6, '0')}`;
    await connection.execute('UPDATE body_checkins SET reference = ? WHERE id = ?', [reference, created.insertId]);
    await connection.commit();
    inTransaction = false;
    return { id: created.insertId, reference, status: 'NEW', repeated: false, changesNotSaved: false };
  } catch (error) {
    if (inTransaction) await connection.rollback();
    if (uniqueRequest && error.code === 'ER_DUP_ENTRY') {
      const [existing] = await db.execute('SELECT id, reference, status, region, selected_regions_json, duration, symptoms, goal, safety, first_name, surname, email, phone FROM body_checkins WHERE request_id = ?', [uniqueRequest]);
      if (existing.length) return checkinResult(existing[0], { region, regions: selectedRegionsOrdered, answers, firstName, surname, email: contactEmail, phone: contactPhone });
    }
    throw error;
  } finally { connection.release(); }
}

export async function resumeBodyCheckin(db, input) {
  const token = requestId(input.requestId);
  if (!token) throw bad('A saved check-in token is required.');
  const [[row]] = await db.execute(`SELECT c.reference, c.status, c.region, c.selected_regions_json,
    c.duration, c.symptoms, c.goal, c.safety, c.first_name, c.surname, c.email, c.phone,
    b.reference AS booking_reference, b.status AS booking_status
    FROM body_checkins c LEFT JOIN bookings b ON b.body_checkin_id=c.id WHERE c.request_id=?`, [token]);
  if (!row) throw new HttpError(404, 'CHECKIN_NOT_FOUND', 'This saved check-in is unavailable. Start a new check-in or contact Casa Hijama.');
  return { reference: row.reference, status: row.status,
    selectedRegions: row.selected_regions_json == null ? [row.region] : typeof row.selected_regions_json === 'string' ? JSON.parse(row.selected_regions_json) : row.selected_regions_json,
    answers: { duration: row.duration, symptoms: row.symptoms, goal: row.goal, safety: row.safety },
    firstName: row.first_name, surname: row.surname, email: row.email, phone: row.phone,
    booking: row.booking_reference ? { reference: row.booking_reference, status: row.booking_status } : null };
}
