import { PassThrough, Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { sinkFor } from "./io";

/** A stream whose reader has gone away: every write fails with EPIPE (the error is reported to the callback and emitted). */
function brokenPipe(): Writable {
  return new Writable({
    write(_chunk, _enc, cb) {
      const err = Object.assign(new Error("write EPIPE"), { code: "EPIPE" });
      cb(err);
    },
  });
}

describe("sinkFor", () => {
  it("writes strings and bytes to the stream", async () => {
    const stream = new PassThrough();
    const sink = sinkFor(stream as unknown as NodeJS.WriteStream);
    await sink.write("ab");
    await sink.write(new Uint8Array([99]));
    expect(stream.read().toString()).toBe("abc");
  });

  it("ends quietly when the reader closed the pipe (EPIPE), including later writes", async () => {
    const stream = brokenPipe();
    const sink = sinkFor(stream as unknown as NodeJS.WriteStream);
    await expect(sink.write("first")).resolves.toBeUndefined();
    await new Promise((r) => setImmediate(r)); // let the stream emit its 'error' event; it must not be unhandled
    await expect(sink.write("second")).resolves.toBeUndefined();
  });

  it("still rejects for other write errors", async () => {
    const stream = new Writable({
      write(_chunk, _enc, cb) {
        cb(Object.assign(new Error("disk full"), { code: "ENOSPC" }));
      },
    });
    const sink = sinkFor(stream as unknown as NodeJS.WriteStream);
    await expect(sink.write("x")).rejects.toThrow("disk full");
  });
});
