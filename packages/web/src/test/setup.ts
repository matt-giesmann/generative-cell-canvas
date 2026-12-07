import { afterEach } from "vitest";
import { cleanup, configure } from "@testing-library/react";
import { installFakeCanvas, resetCanvasBehavior } from "./fakeCanvas";
import { FakeSocket } from "./fakeSocket";

configure({ asyncUtilTimeout: 4000 }); // headroom for slow runs under load (default 1000 ms)
installFakeCanvas();
afterEach(() => {
  cleanup();
  window.localStorage.clear(); // no test may see another test's saved presets or draft
  resetCanvasBehavior();
  FakeSocket.reset();
});

// CodeMirror measures text with Range geometry that jsdom does not implement (needed once whole-app tests mount the editors).
const emptyRect = { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}) } as DOMRect;
const noRects = { length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => emptyRect;
Range.prototype.getClientRects = () => noRects;
