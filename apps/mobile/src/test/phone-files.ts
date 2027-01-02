/** The phone's files, in memory. Stands in for expo-file-system (see setup.ts). */
export const disk = new Map<string, Uint8Array>();

interface UploadOptions {
  httpMethod?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onProgress?: (progress: { bytesSent: number; totalBytes: number }) => void;
}
type Upload = (url: string, bytes: Uint8Array, options: UploadOptions) => Promise<number>;
/** What a PUT to the storage answers. Tests can replace it. */
export const network: { upload: Upload } = { upload: () => Promise.resolve(200) };

const join = (parts: (string | { uri: string })[]) =>
  parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');

export class File {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  get name() {
    return this.uri.split('/').at(-1) ?? '';
  }
  get exists() {
    return disk.has(this.uri);
  }
  get size() {
    return disk.get(this.uri)?.length ?? 0;
  }
  private content(): Uint8Array {
    const content = disk.get(this.uri);
    if (!content) throw new Error(`No such file: ${this.uri}`);
    return content;
  }
  bytes() {
    return Promise.resolve(this.content());
  }
  write(content: Uint8Array) {
    disk.set(this.uri, content);
    return Promise.resolve();
  }
  move(to: File) {
    disk.set(to.uri, this.content());
    disk.delete(this.uri);
    this.uri = to.uri;
    return Promise.resolve();
  }
  delete() {
    this.content();
    disk.delete(this.uri);
  }
  async upload(url: string, options: UploadOptions) {
    return { status: await network.upload(url, this.content(), options), body: '', headers: {} };
  }
}

export class Directory {
  readonly uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  readonly exists = true;
  create() {
    // Folders need not exist here.
  }
  list() {
    return [...disk.keys()]
      .filter((uri) => uri.startsWith(`${this.uri}/`))
      .map((uri) => new File(uri));
  }
}

export const Paths = {
  document: new Directory('file:///documents'),
  cache: new Directory('file:///cache'),
};
export const UploadType = { BINARY_CONTENT: 0, MULTIPART: 1 };
