import { FOLDER_MIME, type DriveFile } from "../src/cloud-drive";

interface StoredFile extends DriveFile {
  bytes: Uint8Array;
  trashed: boolean;
}

export class MockDrive {
  files = new Map<string, StoredFile>();
  uploadCount = 0;
  private seq = 1;
  clock = Date.parse("2026-12-26T12:00:00.000Z");

  constructor() {
    this.files.set("root", {
      id: "root",
      name: "My Drive",
      mimeType: FOLDER_MIME,
      parents: [],
      bytes: new Uint8Array(),
      trashed: false,
    });
  }

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    const auth = new Headers(init?.headers).get("Authorization");
    if (!auth?.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);

    if (url.pathname === "/drive/v3/about") {
      return json({ user: { displayName: "Test Artist", emailAddress: "artist@example.com", photoLink: "" } });
    }

    if (url.pathname === "/drive/v3/files" && method === "GET") {
      const q = url.searchParams.get("q") ?? "";
      const files = [...this.files.values()].filter((file) => file.id !== "root" && !file.trashed && matches(file, q));
      return json({ files: files.map(publicFile) });
    }

    const fileMatch = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (fileMatch && method === "GET") {
      const file = this.files.get(decodeURIComponent(fileMatch[1]));
      if (!file || file.trashed) return json({ error: "not found" }, 404);
      if (url.searchParams.get("alt") === "media") {
        return new Response(file.bytes, { status: 200, headers: { "Content-Type": file.mimeType } });
      }
      return json(publicFile(file));
    }

    if (url.pathname === "/drive/v3/files" && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { name: string; mimeType: string; parents?: string[] };
      const created = this.create(body.name, body.mimeType, body.parents?.[0] ?? "root", new Uint8Array());
      return json(publicFile(created));
    }

    if (fileMatch && method === "PATCH") {
      const file = this.files.get(decodeURIComponent(fileMatch[1]));
      if (!file) return json({ error: "not found" }, 404);
      const body = JSON.parse(String(init?.body ?? "{}")) as { name?: string };
      if (body.name) file.name = body.name;
      this.touch(file);
      return json(publicFile(file));
    }

    if (url.pathname === "/upload/drive/v3/files" && method === "POST") {
      const parsed = parseMultipart(init);
      const created = this.create(parsed.name, parsed.mimeType, parsed.parents?.[0] ?? "root", parsed.bytes);
      this.uploadCount += 1;
      return json(publicFile(created));
    }

    const uploadMatch = url.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/);
    if (uploadMatch && method === "PATCH") {
      const file = this.files.get(decodeURIComponent(uploadMatch[1]));
      if (!file) return json({ error: "not found" }, 404);
      const parsed = parseMultipart(init);
      file.name = parsed.name || file.name;
      file.mimeType = parsed.mimeType || file.mimeType;
      file.bytes = parsed.bytes;
      this.touch(file);
      this.uploadCount += 1;
      return json(publicFile(file));
    }

    return json({ error: `unhandled ${method} ${url.pathname}` }, 500);
  };

  listByName(name: string): StoredFile[] {
    return [...this.files.values()].filter((file) => file.name === name && file.id !== "root");
  }

  private create(name: string, mimeType: string, parentId: string, bytes: Uint8Array): StoredFile {
    const id = `file_${this.seq++}`;
    const file: StoredFile = {
      id,
      name,
      mimeType,
      parents: [parentId],
      bytes,
      trashed: false,
      modifiedTime: new Date(this.clock).toISOString(),
    };
    this.files.set(id, file);
    return file;
  }

  bumpClock(ms = 60_000): void {
    this.clock += ms;
  }

  private touch(file: StoredFile): void {
    this.clock += 1000;
    file.modifiedTime = new Date(this.clock).toISOString();
  }
}

function publicFile(file: StoredFile): DriveFile {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    parents: file.parents,
    modifiedTime: file.modifiedTime,
    size: String(file.bytes.length),
  };
}

function matches(file: StoredFile, query: string): boolean {
  const name = /name = '((?:\\'|[^'])*)'/.exec(query)?.[1]?.replace(/\\'/g, "'");
  const mime = /mimeType = '((?:\\'|[^'])*)'/.exec(query)?.[1];
  const parent = /'((?:\\'|[^'])*)' in parents/.exec(query)?.[1];
  if (query.includes("trashed = false") && file.trashed) return false;
  if (name && file.name !== name) return false;
  if (mime && file.mimeType !== mime) return false;
  if (parent && !(file.parents ?? []).includes(parent)) return false;
  return true;
}

function parseMultipart(init?: RequestInit): { name: string; mimeType: string; parents?: string[]; bytes: Uint8Array } {
  const headers = new Headers(init?.headers);
  const contentType = headers.get("Content-Type") ?? "";
  const boundary = /boundary=([^;]+)/.exec(contentType)?.[1];
  const raw = bodyBytes(init?.body);
  if (!boundary) {
    return { name: "file", mimeType: "application/octet-stream", bytes: raw };
  }
  const text = new TextDecoder("latin1").decode(raw);
  const parts = text.split(`--${boundary}`).slice(1, -1);
  let meta: { name?: string; mimeType?: string; parents?: string[] } = {};
  let bytes = new Uint8Array();
  let mimeType = "application/octet-stream";
  parts.forEach((part, index) => {
    const split = part.indexOf("\r\n\r\n");
    if (split < 0) return;
    const head = part.slice(0, split);
    let body = part.slice(split + 4);
    if (body.endsWith("\r\n")) body = body.slice(0, -2);
    if (index === 0) {
      meta = JSON.parse(body) as typeof meta;
    } else {
      mimeType = /Content-Type: ([^\r\n]+)/.exec(head)?.[1] ?? mimeType;
      bytes = Uint8Array.from(body, (char) => char.charCodeAt(0));
    }
  });
  return { name: meta.name ?? "file", mimeType: meta.mimeType ?? mimeType, parents: meta.parents, bytes };
}

function bodyBytes(body: BodyInit | null | undefined): Uint8Array {
  if (!body) return new Uint8Array();
  if (body instanceof Uint8Array) return body;
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (typeof body === "string") return new TextEncoder().encode(body);
  throw new Error("Unsupported mock body");
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}
