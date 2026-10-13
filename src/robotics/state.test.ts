import { expect, it } from "vitest";
import { readArticulation } from "./state";
it("normalizes neutral and finite bounded inputs and rejects unrecognized payloads", () => {
  expect(
    readArticulation("humanoid", {
      version: 1,
      values: { "left-elbow.flexion": -10 },
    }),
  ).toBeUndefined();
  expect(
    readArticulation("humanoid", {
      version: 1,
      values: { "left-elbow.flexion": 160 },
    }),
  ).toEqual({ version: 1, values: { "left-elbow.flexion": 140 } });
  for (const input of [
    null,
    [],
    { version: 1, values: { invalid: 5 } },
    {
      version: 1,
      values: Object.fromEntries(
        Array.from({ length: 65 }, (_, n) => ["key" + n, 1]),
      ),
    },
    { version: 1, values: { "left-elbow.flexion": Infinity } },
  ])
    expect(() => readArticulation("humanoid", input)).toThrow();
  expect(() =>
    readArticulation("camera", { version: 1, values: {} }),
  ).toThrow();
});
