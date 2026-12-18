// Run with node --test tests/guestbook-layout.test.mjs (Node 24).
import assert from "node:assert/strict";
import test from "node:test";
import { compose, clearance, safe, outline } from "../src/lib/guestbookAdaptiveLayout.ts";

function scene(w, h) {
  const H = Math.min(h * 0.53, w * 0.42);
  const X = w > 860 ? w * 0.625 : w / 2;
  const body = { x: X - H * 0.2, y: h * 0.46 - H / 2, w: H * 0.4, h: H };
  const contour = outline(body);
  const title = w > 860
    ? { x: 32, y: h * 0.24, w: w * 0.35, h: h * 0.44 }
    : { x: 32, y: 25, w: w - 64, h: 100 };
  const dock = { x: w / 2 - 200, y: h - 110, w: 400, h: 52 };
  return { w, h, body, contour, gap: 12, obstacles: [title, dock, ...contour] };
}
const row = (id, w, h = 50) => ({ id, variants: [{ key: w, w, h }] });
const notes = [52, 45, 220, 99, 119, 151, 136].map((w, i) => row(String(i), w));

test("every seed fits only the newest prefix within the character envelope", () => {
  for (const [w, h] of [[1280,644],[768,1024],[1024,768],[1920,1080],[600,740]]) {
    const s = scene(w, h);
    for (let seed = 1; seed <= 12; seed++) {
      const plan = compose(s, notes, { seed });
      assert.ok(plan.length >= 4);
      plan.forEach((b, i) => {
        assert.equal(b.id, notes[i].id);
        assert.ok(safe(b, s, plan.slice(0, i)));
        assert.ok(clearance(b, s) <= Math.max(66, Math.min(s.body.h * 0.27, 138)));
      });
    }
  }
});
test("one unplaceable message blocks every older message", () => {
  const s = scene(1280, 800);
  const blocker = row("long", 1500);
  assert.deepEqual(compose(s, [blocker, ...notes]), []);
  assert.deepEqual(compose(s, [notes[0], blocker, notes[1]]).map(b => b.id), ["0"]);
});
test("a stamp on an older visible note can reuse its neighbours", () => {
  const s = scene(1440, 900);
  const prefix = notes.slice(0, 4);
  const previous = compose(s, prefix, { seed: 2 });
  const stamped = compose(s, [prefix[0], row("1", 85), ...prefix.slice(2)], { previous, seed: 2 });
  assert.equal(stamped.length, 4);
  assert.equal(stamped[1].w, 85);
  for (const i of [0,2,3]) assert.deepEqual(stamped[i], previous[i]);
});
