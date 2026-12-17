// The structured data (src/lib/schema.ts) stays inside the claims check: no ratings or reviews, the real phone number,
// FAQ answers as plain text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { organization, softwareApplication, faqPage } from '../src/lib/schema.ts';
import { PRICING_FAQ, RESTAURANT_FAQ, RETAIL_FAQ, MINIMART_FAQ, PETROL_FAQ, PARKING_FAQ } from '../src/lib/faq.ts';

test('the business is a LocalBusiness carrying the phone number, with no invented address or hours', () => {
  const o = organization();
  // Service-area local business (owner, 2026-11-13): LocalBusiness + areaServed, no street address (managed in a
  // Google Business Profile), as Google advises for a "we come to you" business.
  assert.equal(o['@type'], 'LocalBusiness');
  assert.equal(o.telephone, '+254717675635');
  assert.equal(o.areaServed.name, 'Kenya');
  // Nothing invented: address, opening hours and social links stay out until they are real.
  assert.ok(!('address' in o) && !('openingHoursSpecification' in o) && !('sameAs' in o));
});

test('SoftwareApplication has no ratings, reviews or draft prices', () => {
  const s = JSON.stringify(softwareApplication('x'));
  assert.ok(!/aggregateRating|review|offers/i.test(s));
});

test('SoftwareApplication names every business type ZapTill serves', () => {
  // Public scope (owner, 2026-12-17): the public site markets every business type, so each audience is named.
  const s = softwareApplication('x');
  const types = s.audience.map((a) => a.audienceType).join(' | ');
  for (const t of ['Restaurants', 'Bars', 'Quick-service', 'Shops', 'Minimarts', 'Petrol', 'Car parks']) assert.ok(types.includes(t), t);
});

test('FAQPage answers are plain text, one per question', () => {
  for (const items of [PRICING_FAQ, RESTAURANT_FAQ, RETAIL_FAQ, MINIMART_FAQ, PETROL_FAQ, PARKING_FAQ]) {
    const f = faqPage(items);
    assert.equal(f.mainEntity.length, items.length);
    for (const q of f.mainEntity) assert.ok(!/[<>]/.test(q.acceptedAnswer.text), q.name);
  }
});
