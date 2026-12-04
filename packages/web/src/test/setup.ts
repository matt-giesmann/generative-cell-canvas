import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { installFakeCanvas, resetCanvasBehavior } from "./fakeCanvas";

installFakeCanvas();
afterEach(() => {
  cleanup();
  window.localStorage.clear(); // no test may see another test's saved presets or draft
  resetCanvasBehavior();
});

// CodeMirror measures text with Range geometry that jsdom does not implement (needed once whole-app tests mount the editors).
const emptyRect = { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}) } as DOMRect;
const noRects = { length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => emptyRect;
Range.prototype.getClientRects = () => noRects;
