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

function sinkFor(stream: NodeJS.WriteStream): Sink {
  return {
    write: (data) =>
      new Promise<void>((resolve, reject) => {
        stream.write(data, (err) => (err ? reject(err) : resolve()));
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
