import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
const source = readFileSync(new URL('../client/src/pages/Home.tsx', import.meta.url), 'utf8');
test('restores the original static editorial hero using the unmodified founder image', () => {
  const hero = readFileSync(new URL('../client/public/jbh_homepage_hero.jpg', import.meta.url));
  const hash = createHash('sha1').update(`blob ${hero.length}\0`).update(hero).digest('hex');
  assert.equal(hash, "c77d79d41819dfe956e6b912174ea7f14467607a");
  assert.match(source, /src="\/jbh_homepage_hero.jpg"/);
  assert.doesNotMatch(source, /jbh-hero-(?:breathe|shimmer)/);
  assert.match(source, /button-shop-hero-mobile/);
});
test('shows the values first without reintroducing non-live buying or removing Hair Match', () => {
  const values = source.indexOf('VALUES.map');
  const listing = source.indexOf('home-catalog-verified-empty');
  const hairMatch = source.indexOf('hair-match-home-offer');
  assert.ok(values > 0 && listing > values && hairMatch > listing);
  assert.match(source, /useCommerceCatalog\(\)/);
  assert.match(source, /catalogUnavailable \? \[\] : products/);
  assert.match(source, /button-start-hair-match-home/);
});

// Recurrence guard (2026-12-22 lane1): hero must not promise buying while
// ordering is paused. Buttons browse; the paused state is stated in the hero.
test('hero states ordering paused and browses instead of shop-now', () => {
  assert.doesNotMatch(source, /Shop Now <ArrowRight/);
  assert.match(source, /Browse the Collection <ArrowRight/);
  assert.match(source, /data-testid="hero-ordering-paused"/);
  assert.match(source, /data-testid="hero-ordering-paused-mobile"/);
  assert.match(source, /Online ordering is temporarily paused — browsing only\./);
});
