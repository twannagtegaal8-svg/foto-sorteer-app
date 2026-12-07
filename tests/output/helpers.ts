// In-memory FileSystemDirectoryHandle fake.
export class FakeFile { constructor(public data: Blob[] = []) {} }
export class FakeDir {
  dirs = new Map<string, FakeDir>(); files = new Map<string, FakeFile>();
  kind = 'directory' as const;
  constructor(public name = 'root') {}
  async getDirectoryHandle(name: string, o?: { create?: boolean }) {
    let d = this.dirs.get(name);
    if (!d) { if (!o?.create) throw new DOMException('nf', 'NotFoundError'); d = new FakeDir(name); this.dirs.set(name, d); }
    return d;
  }
  async getFileHandle(name: string, o?: { create?: boolean }) {
    let f = this.files.get(name);
    if (!f) { if (!o?.create) throw new DOMException('nf', 'NotFoundError'); f = new FakeFile(); this.files.set(name, f); }
    return { getFile: async () => new File(f!.data, name), createWritable: async () => ({
      write: async (b: Blob) => { f!.data.push(b); }, close: async () => {},
    }) };
  }
}
export const asDir = (d: FakeDir) => d as unknown as FileSystemDirectoryHandle;
