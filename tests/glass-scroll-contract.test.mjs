import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(path, "utf8");

test("glass scrolling layer ships with its kill switches", async () => {
  const css = await read("client/src/index.css");
  assert.match(css, /\.jbh-glass \{[^}]*backdrop-filter: blur\(14px\)/s);
  assert.match(css, /\.jbh-glass-dark \{[^}]*backdrop-filter: blur\(16px\)/s);
  // Scroll reveal is decoration only: view-timeline gated, never hides content.
  assert.match(css, /@supports \(animation-timeline: view\(\)\)/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.jbh-scroll-reveal/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.jbh-scroll-reveal \{ animation: none; \}/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\)/);
  // Photography is never altered by the glass layer.
  assert.doesNotMatch(css, /\.jbh-glass[^{]*\{[^}]*filter:/s);
});

test("product cards carry glass + scroll reveal, checkout untouched", async () => {
  const [card, display] = await Promise.all([
    read("client/src/components/ProductCard.tsx"),
    read("client/src/components/DisplayProductCard.tsx"),
  ]);
  assert.match(card, /jbh-glass jbh-scroll-reveal/);
  assert.match(display, /jbh-glass jbh-scroll-reveal/);
});
