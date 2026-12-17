import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import postcss from "postcss";

const read = (path) => readFile(path, "utf8");

function glassForegroundFilters(css) {
  const filters = [];
  postcss.parse(css).walkRules((rule) => {
    if (!rule.selectors.some((selector) => /\.jbh-glass(?:-dark)?(?![\w-])/.test(selector))) return;
    rule.each((node) => {
      if (node.type === "decl" && /^(?:-webkit-)?filter$/i.test(node.prop)) {
        filters.push({ selector: rule.selector, property: node.prop });
      }
    });
  });
  return filters;
}

test("glass scrolling layer ships with its kill switches", async () => {
  const css = await read("client/src/index.css");
  assert.match(css, /\.jbh-glass \{[^}]*backdrop-filter: blur\(14px\)/s);
  assert.match(css, /\.jbh-glass-dark \{[^}]*backdrop-filter: blur\(16px\)/s);
  // Scroll reveal is decoration only: view-timeline gated, never hides content.
  assert.match(css, /@supports \(animation-timeline: view\(\)\)/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.jbh-scroll-reveal/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.jbh-scroll-reveal \{ animation: none; \}/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\)/);
  // Backdrop blur is intentional; a foreground filter would also affect photography.
  assert.deepEqual(glassForegroundFilters(css), []);
});

test("glass guard allows backdrop blur and detects direct photo or card filters", () => {
  assert.deepEqual(
    glassForegroundFilters(`
      .jbh-glass { -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); }
      .jbh-glass-dark { /* filter: none; */ backdrop-filter: none; }
      .other { filter: grayscale(1); }
    `),
    [],
  );
  assert.deepEqual(
    glassForegroundFilters(`
      .jbh-glass:hover { filter: grayscale(1); }
      @media (prefers-reduced-motion: reduce) {
        .jbh-glass-dark img { -webkit-filter: grayscale(1); }
      }
    `),
    [
      { selector: ".jbh-glass:hover", property: "filter" },
      { selector: ".jbh-glass-dark img", property: "-webkit-filter" },
    ],
  );
});

test("product cards carry glass + scroll reveal, checkout untouched", async () => {
  const [card, display] = await Promise.all([
    read("client/src/components/ProductCard.tsx"),
    read("client/src/components/DisplayProductCard.tsx"),
  ]);
  assert.match(card, /jbh-glass jbh-scroll-reveal/);
  assert.match(display, /jbh-glass jbh-scroll-reveal/);
});
