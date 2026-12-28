import { businessProfileFromSettings } from './business-profile.mjs';

export const canonicalBusinessUrl = 'https://www.casahijema.com';
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const text = value => typeof value === 'string' ? value.trim() : '';

export function localBusinessData(values = {}) {
  const profile = businessProfileFromSettings(values);
  const address = {
    '@type': 'PostalAddress',
    streetAddress: text(profile.street),
    addressLocality: text(profile.city),
    postalCode: text(profile.postalCode),
    addressCountry: 'ZA',
  };
  if (text(profile.suburb)) address.addressSubLocality = text(profile.suburb);
  const business = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: 'Casa Hijama',
    url: canonicalBusinessUrl,
    telephone: `+${profile.callPhone}`,
    address,
  };
  if (values.business_facts_confirmed === true) {
    const hours = values.opening_hours;
    if (hours && typeof hours === 'object' && !Array.isArray(hours)) {
      const rows = [];
      for (let day = 0; day < 7; day++) {
        const windows = hours[day] ?? hours[String(day)];
        if (!Array.isArray(windows)) continue;
        for (const window of windows) {
          if (!Array.isArray(window) || window.length !== 2
            || !/^([01]\d|2[0-3]):[0-5]\d$/.test(window[0])
            || !/^([01]\d|2[0-3]):[0-5]\d$/.test(window[1]) || window[0] >= window[1]) continue;
          rows.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${days[day]}`, opens: window[0], closes: window[1] });
        }
      }
      if (rows.length) business.openingHoursSpecification = rows;
    }
  }
  // There is no owner-reviewed business price-range field; never derive one from products.
  return business;
}

export function serializeJsonLd(data) {
  const json = JSON.stringify(data)
    .replace(/[<>&\u2028\u2029]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `<script type="application/ld+json">${json}</script>`;
}

export const localBusinessScript = (values = {}) => serializeJsonLd(localBusinessData(values));
