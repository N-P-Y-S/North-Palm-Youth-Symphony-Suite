import type { Asset, AssetKind, Project } from "./types";

export const CHARACTERS_FOLDER = "Characters & Poses";
export const PROPS_FOLDER = "Props";

export function isBuiltInLibraryFolder(name: string): boolean {
  return name === CHARACTERS_FOLDER || name === PROPS_FOLDER;
}

export function defaultLibraryFolder(kind: AssetKind): string | null {
  if (kind === "pose" || kind === "mouth") return CHARACTERS_FOLDER;
  if (kind === "prop") return PROPS_FOLDER;
  return null;
}

export function libraryFolderNames(project: Pick<Project, "libraryFolders">): string[] {
  const custom = (project.libraryFolders ?? [])
    .map((name) => name.trim())
    .filter((name) => name && !isBuiltInLibraryFolder(name));
  return [CHARACTERS_FOLDER, PROPS_FOLDER, ...new Set(custom)];
}

export function normalizeLibraryFolders(project: Project): void {
  const custom = [...new Set(
    (project.libraryFolders ?? [])
      .map((name) => name.trim())
      .filter((name) => name && !isBuiltInLibraryFolder(name)),
  )];
  project.libraryFolders = custom;
  const allowed = new Set([CHARACTERS_FOLDER, PROPS_FOLDER, ...custom]);
  for (const asset of project.assets) {
    const fallback = defaultLibraryFolder(asset.kind);
    if (!fallback) continue;
    const current = asset.category?.trim() ?? "";
    asset.category = allowed.has(current) ? current : fallback;
  }
}

export function assetsInLibraryFolder(assets: Asset[], folder: string): Asset[] {
  return assets.filter((asset) => {
    if (asset.kind === "photo" || asset.kind === "sticker") return false;
    return (asset.category?.trim() || defaultLibraryFolder(asset.kind)) === folder;
  });
}
