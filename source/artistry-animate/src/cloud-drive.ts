import { escapeDriveQuery } from "./cloud-hash";

export const FOLDER_MIME = "application/vnd.google-apps.folder";

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  modifiedTime?: string;
  size?: string;
}

export interface DriveClientOptions {
  fetch?: typeof fetch;
  getToken: (forceRefresh?: boolean) => Promise<string>;
}

export class DriveClient {
  private readonly fetcher: typeof fetch;
  private readonly getToken: (forceRefresh?: boolean) => Promise<string>;

  constructor(options: DriveClientOptions) {
    this.fetcher = options.fetch ?? fetch;
    this.getToken = options.getToken;
  }

  private async request(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const token = await this.getToken();
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const response = await this.fetcher(url, { ...init, headers });
    if (response.status === 401 && retry) {
      await this.getToken(true);
      return this.request(url, init, false);
    }
    return response;
  }

  private async json<T>(url: string, init: RequestInit = {}): Promise<T> {
    const response = await this.request(url, init);
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Drive request failed (${response.status}): ${text.slice(0, 180)}`);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  async listFiles(query: string): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken = "";
    do {
      const params = new URLSearchParams({
        q: query,
        spaces: "drive",
        pageSize: "100",
        fields: "nextPageToken,files(id,name,mimeType,parents,modifiedTime,size)",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const data = await this.json<{ files?: DriveFile[]; nextPageToken?: string }>(
        `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      );
      files.push(...(data.files ?? []));
      pageToken = data.nextPageToken ?? "";
    } while (pageToken);
    return files;
  }

  async getFile(id: string): Promise<DriveFile | null> {
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,parents,modifiedTime,size`,
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Could not read Drive file (${response.status})`);
    return (await response.json()) as DriveFile;
  }

  async findChild(parentId: string, name: string, mimeType?: string): Promise<DriveFile | null> {
    const parts = [`'${escapeDriveQuery(parentId)}' in parents`, `name = '${escapeDriveQuery(name)}'`, "trashed = false"];
    if (mimeType) parts.push(`mimeType = '${escapeDriveQuery(mimeType)}'`);
    const files = await this.listFiles(parts.join(" and "));
    return files[0] ?? null;
  }

  async findOrCreateFolder(name: string, parentId?: string): Promise<DriveFile> {
    const parts = [`name = '${escapeDriveQuery(name)}'`, `mimeType = '${FOLDER_MIME}'`, "trashed = false"];
    if (parentId) parts.push(`'${escapeDriveQuery(parentId)}' in parents`);
    else parts.push("'root' in parents");
    const existing = await this.listFiles(parts.join(" and "));
    if (existing[0]) return existing[0];
    return this.createFolder(name, parentId);
  }

  async createFolder(name: string, parentId?: string): Promise<DriveFile> {
    const body: { name: string; mimeType: string; parents?: string[] } = { name, mimeType: FOLDER_MIME };
    if (parentId) body.parents = [parentId];
    return this.json<DriveFile>("https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,parents,modifiedTime", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async renameFile(id: string, name: string): Promise<DriveFile> {
    return this.json<DriveFile>(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,parents,modifiedTime`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      },
    );
  }

  async listChildren(parentId: string): Promise<DriveFile[]> {
    return this.listFiles(`'${escapeDriveQuery(parentId)}' in parents and trashed = false`);
  }

  async downloadBytes(id: string): Promise<Uint8Array> {
    const response = await this.request(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`);
    if (!response.ok) throw new Error(`Could not download Drive file (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async downloadText(id: string): Promise<string> {
    const bytes = await this.downloadBytes(id);
    return new TextDecoder().decode(bytes);
  }

  async uploadFile(options: {
    name: string;
    parentId: string;
    mimeType: string;
    bytes: Uint8Array;
    existingId?: string;
  }): Promise<DriveFile> {
    const metadata: { name: string; mimeType: string; parents?: string[] } = {
      name: options.name,
      mimeType: options.mimeType,
    };
    if (!options.existingId) metadata.parents = [options.parentId];
    const boundary = `aa_${Math.random().toString(36).slice(2)}`;
    const preamble =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: ${options.mimeType}\r\n\r\n`;
    const closing = `\r\n--${boundary}--`;
    const body = concatBytes(new TextEncoder().encode(preamble), options.bytes, new TextEncoder().encode(closing));
    const url = options.existingId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(options.existingId)}?uploadType=multipart&fields=id,name,mimeType,parents,modifiedTime`
      : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,parents,modifiedTime";
    return this.json<DriveFile>(url, {
      method: options.existingId ? "PATCH" : "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
    });
  }
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
