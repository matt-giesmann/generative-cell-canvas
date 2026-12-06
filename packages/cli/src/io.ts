/** Somewhere to write: a stream, or a test buffer. Resolves when the data has been handed to the OS. */
export interface Sink {
  write(data: string | Uint8Array): Promise<void>;
}

/** Everything the commands touch outside the file system. The tests replace it. */
export interface Io {
  /** Directory that relative paths are resolved against. */
  cwd: string;
  /** True when standard output is a terminal (a PNG is not written there). */
  stdoutIsTty: boolean;
  stdin(): Promise<Uint8Array>;
  stdout: Sink;
  stderr: Sink;
}

/**
 * A sink for a process stream. When the reader has gone away (`render -o - | head`) the stream fails with EPIPE:
 * that is the reader's choice, not an error, so it is swallowed (the stream also emits an 'error' event, which
 * would otherwise crash the process) and later writes do nothing. Other write errors still reject.
 */
export function sinkFor(stream: NodeJS.WriteStream): Sink {
  let closed = false;
  // Other write errors are also emitted as events; the write callback reports them, so the event is only observed here.
  stream.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EPIPE") closed = true;
  });
  return {
    write: (data) =>
      new Promise<void>((resolve, reject) => {
        if (closed) return resolve();
        stream.write(data, (err) => {
          if (!err) return resolve();
          if ((err as NodeJS.ErrnoException).code === "EPIPE") {
            closed = true;
            return resolve();
          }
          reject(err);
        });
      }),
  };
}

/** The real process streams. */
export function processIo(): Io {
  return {
    cwd: process.cwd(),
    stdoutIsTty: process.stdout.isTTY === true,
    stdout: sinkFor(process.stdout),
    stderr: sinkFor(process.stderr),
    async stdin() {
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
      return Buffer.concat(chunks);
    },
  };
}
