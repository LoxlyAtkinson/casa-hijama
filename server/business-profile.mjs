import { bad } from './api-utils.mjs';

export const defaultBusinessProfile = Object.freeze({
  street: '77 Belgravia Road', suburb: 'Athlone', city: 'Cape Town', postalCode: '7764', callPhone: '27838738292',
});

function plain(value, label, max) {
  if (typeof value !== 'string' || /[<>\r\n\0]/.test(value)) throw bad(`Enter a valid ${label.toLowerCase()}.`);
  const text = value.trim().replace(/[ \t]+/g, ' ');
  if (!text || text.length > max) throw bad(`Enter a valid ${label.toLowerCase()}.`);
  return text;
}

export function validateBusinessProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !Object.hasOwn(defaultBusinessProfile, key))) throw bad('Choose a valid business profile.');
  const street = plain(value.street, 'Street address', 120);
  const suburb = plain(value.suburb, 'Suburb', 80);
  const city = plain(value.city, 'City', 80);
  const postalCode = plain(value.postalCode, 'Postal code', 12);
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{2,11}$/.test(postalCode)) throw bad('Enter a valid postal code.');
  const supplied = String(value.callPhone || '').trim();
  if (!/^\+?[0-9 ()-]{9,20}$/.test(supplied)) throw bad('Enter a valid public call number.');
  const digits = supplied.replace(/\D/g, '');
  const callPhone = /^0\d{9}$/.test(digits) ? `27${digits.slice(1)}` : digits;
  if (!/^27\d{9}$/.test(callPhone)) throw bad('Use a South African phone number with 0 or 27 country code.');
  return { street, suburb, city, postalCode, callPhone };
}

export function businessProfileFromSettings(settings) {
  try { return validateBusinessProfile(settings?.business_profile ?? defaultBusinessProfile); }
  catch { return { ...defaultBusinessProfile }; }
}
