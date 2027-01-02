import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const paths = [
  '.agents/skills/superthink/SKILL.md',
  '.agents/skills/superspeed/SKILL.md',
  '.agents/skills/makeover/SKILL.md',
];
const read = path => readFileSync(path, 'utf8');

test('all three JBH OS skills are declared in the public Control Room surface', () => {
  const manifest = JSON.parse(read('control-room.manifest.json'));
  for (const path of paths) assert.ok(manifest.controlRoom.surfaces.includes(path), path);
});

test('each OS has its own framework, tiers, prompt and no-money boundary', () => {
  const [superthink, superspeed, makeover] = paths.map(read);
  for (const content of [superthink, superspeed, makeover]) {
    assert.match(content, /## Framework/);
    assert.match(content, /## Tiers/);
    assert.match(content, /## Prompt/);
    assert.match(content, /Founder STOP/);
    assert.match(content, /No agent may move money/);
    assert.match(content, /non-authorizing/);
  }
  assert.match(superthink, /catalog truth/i);
  assert.match(superspeed, /exact head/i);
  assert.match(makeover, /approved brand assets/i);
  assert.notEqual(superthink, superspeed);
  assert.notEqual(superspeed, makeover);
});

test('Founder Intelligence exposes the three command names without granting authority', () => {
  const founder = read('AGENTS_FOUNDER_INTELLIGENCE.md');
  const agents = read('AGENTS.md');
  for (const command of ['/superthink', '/superspeed', '/makeover']) {
    assert.ok(founder.includes(command));
    assert.ok(agents.includes(command));
  }
  assert.match(founder, /reasoning\/planning modes only/);
  assert.match(founder, /never grant tool/);
});
