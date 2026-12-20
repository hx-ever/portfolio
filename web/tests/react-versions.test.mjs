import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("React and React DOM resolve to identical releases", () => {
  const { packages } = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  const react = packages["node_modules/react"].version;
  const dom = packages["node_modules/react-dom"].version;
  assert.equal(react, dom, "Update react and react-dom together with a compatible @react-three/fiber");
});
