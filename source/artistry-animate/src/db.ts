import { migrateProject } from "./migrate";
import { MY_SOUNDS } from "./sound-library";
import { MY_STICKERS } from "./sticker-library";
import type { CustomSfx, Folder, Project, ProjectSummary } from "./types";
import type { LibrarySticker } from "./sticker-library";

const DB_NAME = "artistry-animate";
const PROJECTS = "projects";
const FOLDERS = "folders";
const META = "meta";
const CLOUD = "cloud";
const SOUNDS = "sounds";
const STICKERS = "stickers";
const LEGACY_KEY = "current";

export interface DeviceSoundLibrary {
  sounds: CustomSfx[];
  categories: string[];
}

export interface DeviceStickerLibrary {
  stickers: LibrarySticker[];
  categories: string[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 5);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS);
      if (!db.objectStoreNames.contains(FOLDERS)) db.createObjectStore(FOLDERS);
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      if (!db.objectStoreNames.contains(CLOUD)) db.createObjectStore(CLOUD);
      if (!db.objectStoreNames.contains(SOUNDS)) db.createObjectStore(SOUNDS);
      if (!db.objectStoreNames.contains(STICKERS)) db.createObjectStore(STICKERS);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
  });
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

export async function migrateLegacyStore(): Promise<Project | null> {
  return withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], "readwrite");
    const store = tx.objectStore(PROJECTS);
    const legacy = await requestValue(store.get(LEGACY_KEY));
    if (!legacy) {
      await txDone(tx);
      return null;
    }
    const project = migrateProject(legacy);
    if (project) {
      store.put(project, project.id);
      store.delete(LEGACY_KEY);
      tx.objectStore(META).put(project.id, "currentId");
    } else {
      store.delete(LEGACY_KEY);
    }
    await txDone(tx);
    return project;
  });
}

export async function saveProject(project: Project, touch = true): Promise<void> {
  if (touch) project.updatedAt = Date.now();
  await withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], "readwrite");
    tx.objectStore(PROJECTS).put(project, project.id);
    tx.objectStore(META).put(project.id, "currentId");
    await txDone(tx);
  });
}

export async function saveCloudValue(key: string, value: unknown): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(CLOUD, "readwrite");
    tx.objectStore(CLOUD).put(value, key);
    await txDone(tx);
  });
}

export async function loadCloudValue<T>(key: string): Promise<T | null> {
  return withDb(async (db) => {
    const tx = db.transaction(CLOUD, "readonly");
    const value = (await requestValue(tx.objectStore(CLOUD).get(key))) as T | undefined;
    await txDone(tx);
    return value ?? null;
  });
}

export async function loadCloudQueue(): Promise<string[]> {
  return (await loadCloudValue<string[]>("queue")) ?? [];
}

export async function saveCloudQueue(ids: string[]): Promise<void> {
  await saveCloudValue("queue", [...new Set(ids)]);
}

export async function loadProjectById(id: string): Promise<Project | null> {
  return withDb(async (db) => {
    const tx = db.transaction(PROJECTS, "readonly");
    const raw = await requestValue(tx.objectStore(PROJECTS).get(id));
    await txDone(tx);
    return migrateProject(raw);
  });
}

export async function loadCurrentProject(): Promise<Project | null> {
  await migrateLegacyStore();
  return withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], "readonly");
    const currentId = (await requestValue(tx.objectStore(META).get("currentId"))) as string | undefined;
    if (currentId) {
      const raw = await requestValue(tx.objectStore(PROJECTS).get(currentId));
      await txDone(tx);
      const migrated = migrateProject(raw);
      if (migrated) return migrated;
    } else {
      await txDone(tx);
    }
    return null;
  });
}

export async function deleteProject(id: string): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], "readwrite");
    tx.objectStore(PROJECTS).delete(id);
    const currentId = (await requestValue(tx.objectStore(META).get("currentId"))) as string | undefined;
    if (currentId === id) tx.objectStore(META).delete("currentId");
    await txDone(tx);
  });
}

export async function listProjectSummaries(): Promise<ProjectSummary[]> {
  await migrateLegacyStore();
  return withDb(async (db) => {
    const tx = db.transaction(PROJECTS, "readonly");
    const values = await requestValue(tx.objectStore(PROJECTS).getAll());
    await txDone(tx);
    const summaries: ProjectSummary[] = [];
    for (const raw of values) {
      const project = migrateProject(raw);
      if (!project) continue;
      summaries.push({
        id: project.id,
        title: project.title,
        folderId: project.folderId ?? null,
        aspect: project.aspect,
        updatedAt: project.updatedAt,
      });
    }
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

export async function listFolders(): Promise<Folder[]> {
  return withDb(async (db) => {
    const tx = db.transaction(FOLDERS, "readonly");
    const values = (await requestValue(tx.objectStore(FOLDERS).getAll())) as Folder[];
    await txDone(tx);
    return values.sort((a, b) => a.createdAt - b.createdAt);
  });
}

export async function saveFolder(folder: Folder): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, "readwrite");
    tx.objectStore(FOLDERS).put(folder, folder.id);
    await txDone(tx);
  });
}

export async function deleteFolder(id: string): Promise<void> {
  const summaries = await listProjectSummaries();
  await withDb(async (db) => {
    const tx = db.transaction([FOLDERS, PROJECTS], "readwrite");
    tx.objectStore(FOLDERS).delete(id);
    for (const summary of summaries) {
      if (summary.folderId !== id) continue;
      const raw = await requestValue(tx.objectStore(PROJECTS).get(summary.id));
      const project = migrateProject(raw);
      if (!project) continue;
      project.folderId = null;
      tx.objectStore(PROJECTS).put(project, project.id);
    }
    await txDone(tx);
  });
}

export async function clearProject(): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction([PROJECTS, META], "readwrite");
    tx.objectStore(META).delete("currentId");
    await txDone(tx);
  });
}

export async function loadSoundLibrary(): Promise<DeviceSoundLibrary> {
  return withDb(async (db) => {
    const tx = db.transaction(SOUNDS, "readonly");
    const raw = (await requestValue(tx.objectStore(SOUNDS).get("library"))) as DeviceSoundLibrary | undefined;
    await txDone(tx);
    return {
      sounds: (raw?.sounds ?? []).map((sound) => ({ ...sound, category: sound.category?.trim() || MY_SOUNDS })),
      categories: [...new Set((raw?.categories ?? []).map((name) => name.trim()).filter(Boolean))],
    };
  });
}

export async function saveSoundLibrary(library: DeviceSoundLibrary): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(SOUNDS, "readwrite");
    tx.objectStore(SOUNDS).put(
      {
        sounds: library.sounds,
        categories: [...new Set(library.categories.map((name) => name.trim()).filter(Boolean))],
      },
      "library",
    );
    await txDone(tx);
  });
}

export async function loadStickerLibrary(): Promise<DeviceStickerLibrary> {
  return withDb(async (db) => {
    const tx = db.transaction(STICKERS, "readonly");
    const raw = (await requestValue(tx.objectStore(STICKERS).get("library"))) as DeviceStickerLibrary | undefined;
    await txDone(tx);
    return {
      stickers: (raw?.stickers ?? []).map((sticker) => ({ ...sticker, category: sticker.category?.trim() || MY_STICKERS })),
      categories: [...new Set((raw?.categories ?? []).map((name) => name.trim()).filter(Boolean))],
    };
  });
}

export async function saveStickerLibrary(library: DeviceStickerLibrary): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(STICKERS, "readwrite");
    tx.objectStore(STICKERS).put(
      {
        stickers: library.stickers,
        categories: [...new Set(library.categories.map((name) => name.trim()).filter(Boolean))],
      },
      "library",
    );
    await txDone(tx);
  });
}

/** @deprecated v2 compatibility — loads the current project if present. */
export async function loadProject(): Promise<unknown | null> {
  return loadCurrentProject();
}
