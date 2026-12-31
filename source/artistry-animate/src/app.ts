import { MicMeter, decodeAudio, paintWaveform } from "./audio";
import { CloudUi } from "./cloud-ui";
import {
  deleteFolder,
  deleteProject,
  listFolders,
  listProjectSummaries,
  loadProjectById,
  loadSoundLibrary,
  loadStickerLibrary,
  saveFolder,
  saveProject,
  saveSoundLibrary,
  saveStickerLibrary,
} from "./db";
import { hexToHsv, hsvToHex, paintColorWheel, pickWheelColor } from "./color-wheel";
import { removeImageBackground } from "./background-remove";
import { DrawingPad } from "./drawing";
import { snapThresholdSeconds, timelineDragDeltaSeconds, timelineZoomRange, tracksCompatible, volumeDotDrawX } from "./timeline-drag";
import { clampVolume, resetVolume, upsertVolumeKeyframe, volumeAt, volumeKeysOf } from "./volume";
import { exportProjectFrame, exportProjectVideo } from "./export";
import { prepareLibrarySticker, prepareProjectMedia } from "./sticker-media";
import { clipAtTrackTime, nextTrackStop, trackNavStops } from "./timeline-nav";
import { HistoryStack } from "./history";
import { clamp, downloadBlob, formatTime, readFileAsDataUrl, uid } from "./ids";
import {
  cameraAtClip,
  cloneCamera,
  cloneTransform,
  defaultCamera,
  splitCameraKeys,
  splitTransformKeys,
  transformAt,
  upsertCameraKeyframe,
  upsertTransformKeyframe,
} from "./keyframes";
import {
  defaultRunCycle,
  splitRunCycle,
  syncTouchingStarts,
} from "./run";
import {
  assetsInLibraryFolder,
  CHARACTERS_FOLDER,
  defaultLibraryFolder,
  isBuiltInLibraryFolder,
  libraryFolderNames,
  normalizeLibraryFolders,
  PROPS_FOLDER,
} from "./library-folders";
import { migrateProject } from "./migrate";
import {
  canAddTrack,
  createEmptyProject,
  createSampleProject,
  defaultTransform,
  duplicateProject,
  firstTrack,
  makeClip,
  makeTrack,
  tracksOfKind,
  trackLabel,
} from "./project";
import {
  adjacentSeams,
  canvasPoint,
  clipAudioGain,
  findClip,
  getAudioBuffer,
  hitTest,
  hitTestHandle,
  preloadProject,
  projectDuration,
  renderProject,
  screenToWorld,
  setAudioBuffer,
} from "./render";
import {
  DEFAULT_SHORTCUTS,
  applyTheme,
  eventMatchesKey,
  formatShortcut,
  loadShortcuts,
  loadSplitHeight,
  loadTheme,
  modifierHeld,
  saveShortcuts,
  saveSplitHeight,
  saveTheme,
  type RotateModifier,
  type ShortcutMap,
  type ThemeName,
} from "./settings";
import { analyzeVisemeAt, mouthIndexFor, resetLipSyncState } from "./lipsync";
import {
  charactersTalkingWith,
  fallbackTalksWithAfterVoiceDelete,
  normalizeTalksWith,
  TALKS_WITH_ALL,
  TALKS_WITH_NONE,
  talksWithOf,
  voiceTrackLabel,
} from "./talks-with";
import {
  LIBRARY_SOUNDS,
  MY_SOUNDS,
  SOUND_CATEGORIES,
  librarySound,
  remapOldSfxId,
  soundFileUrl,
} from "./sound-library";
import { BUILTIN_STICKERS, MY_STICKERS, STICKER_CATEGORIES, type LibrarySticker } from "./sticker-library";
import { blobToDataUrl, decodeAnimatedFrames, loadStickerCatalog, searchFreeStickers, svgToPngDataUrl, type StickerCatalog } from "./sticker-catalog";
import {
  STICKER_PAGE_SIZE,
  STICKER_SOURCES,
  pageStickerHits,
  sourceById,
  usedStickerSources,
  youtubeCreditLine,
  type FreeStickerHit,
  type StickerSourceId,
} from "./sticker-search";
import { attachScrollSlider, syncAllScrollSliders } from "./scroll-slider";
import { makeWiggleFrames } from "./stick";
import { trimClipEnd, trimClipStart } from "./clip-trim";
import {
  contextMenuActions,
  duplicateAudioClip,
  duplicateVisualClip,
  itemMenuKind,
  replaceClipAudio,
  replaceClipImage,
} from "./item-actions";
import { clampWiggleStrength, DEFAULT_WIGGLE_STRENGTH } from "./wiggle";
import type {
  Aspect,
  Asset,
  CameraState,
  Clip,
  CustomSfx,
  Folder,
  Interp,
  MouthRig,
  MouthSoundTag,
  Project,
  RunSpeed,
  SoundtrackItem,
  Track,
  TrackKind,
  Transform,
  TransitionKind,
} from "./types";
import {
  APP_VERSION,
  CAM_ZOOM_MAX,
  CAM_ZOOM_MIN,
  HANDLE_W,
  HEADER_H,
  LABEL_W,
  MOUTH_SOUND_OPTIONS,
  PLAYHEAD_GRAB,
  ROW_H,
  RUN_POSE_MAX,
  SNAP_PX,
} from "./types";

const COLORS = ["#1a1a1a", "#2f6fed", "#e23b3b", "#2f9e62", "#f0b429", "#ffffff", "#7a4b2a", "#8b5cf6"];
const RECENT_COLORS_KEY = "artistry_animate_recent_colors";

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}

function input(id: string): HTMLInputElement {
  return $(id) as HTMLInputElement;
}

function select(id: string): HTMLSelectElement {
  return $(id) as HTMLSelectElement;
}

function button(id: string): HTMLButtonElement {
  return $(id) as HTMLButtonElement;
}

export function startApp(): void {
  const stage = $("stageCanvas") as HTMLCanvasElement;
  const timeline = $("timelineCanvas") as HTMLCanvasElement;
  const drawCanvas = $("drawCanvas") as HTMLCanvasElement;
  const pad = new DrawingPad(drawCanvas, $("drawViewport"));
  const history = new HistoryStack();

  let project: Project = createSampleProject();
  let time = 0;
  let playing = false;
  let playStarted = 0;
  let playOffset = 0;
  let selectedAssetId: string | null = null;
  let selectedClipId: string | null = null;
  let selectedTrackId: string | null = null;
  let contextClipId: string | null = null;
  let replaceClipId: string | null = null;
  let itemPressTimer = 0;
  let itemPress: { x: number; y: number; pointerId: number } | null = null;
  let itemPressOpened = false;
  let lastItemTap: { t: number; x: number; y: number } | null = null;
  let lastMenuOpenAt = 0;
  let pxPerSec = 80;
  let timelineCssWidth = 900;
  let timelineCssHeight = 200;
  let saveTimer = 0;
  let cameraMode = false;
  let currentInterp: Interp = "smooth";
  let editingAssetId: string | null = null;
  let penSize = 8;
  let eraserSize = 16;
  let savedArtRevision: number | null = null;
  const openLibraryFolders = new Set<string>();
  let libraryFolderEdit: string | null = null;
  let movingLibraryAssetId: string | null = null;
  let deletingLibraryFolder: string | null = null;
  let view: "home" | "editor" = "home";
  let folders: Folder[] = [];
  let activeFolderId: string | "all" = "all";
  let shortcuts: ShortcutMap = loadShortcuts();
  let theme: ThemeName = loadTheme();
  let snapLine: { x: number; end: boolean } | null = null;
  let transitionClipId: string | null = null;
  let capturingShortcut: keyof ShortcutMap | null = null;
  let autoScrollRaf = 0;
  let playheadEdgeDir = 0;
  let cloudUi: CloudUi | null = null;
  const audioCtx = new AudioContext();
  const liveSources: AudioBufferSourceNode[] = [];
  const mic = new MicMeter();
  let recorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];
  let pendingRecording: SoundtrackItem | null = null;
  let pendingTab: string | null = null;
  let selectedVolumeT: number | null = null;
  let saveRecordingStep: "where" | "folder" = "where";
  let saveRecordingTarget: "soundtrack" | "sounds" = "soundtrack";
  let pendingTrackPick: { name: string; src: string; duration: number; soundtrackId?: string; sfxId?: Clip["sfxId"]; customSfxId?: string } | null = null;
  let pendingSoundDelete: { kind: "soundtrack" | "sfx"; id: string } | null = null;
  let previewAudio: HTMLAudioElement | null = null;
  let previewingSoundId: string | null = null;
  let deviceSounds: CustomSfx[] = [];
  let deviceCategories: string[] = [];
  const openSoundFolders = new Set<string>();
  let pendingSfxUpload: { src: string; duration: number; fileName: string } | null = null;
  let editingCustomSfxId: string | null = null;
  let deviceStickers: LibrarySticker[] = [];
  let deviceStickerCategories: string[] = [];
  const openStickerFolders = new Set<string>();
  let pendingStickerUpload: { src: string; fileName: string } | null = null;
  let editingStickerId: string | null = null;
  let stickerCatalog: StickerCatalog | null = null;
  let stickerSearchHits: FreeStickerHit[] = [];
  let stickerSearchShown = STICKER_PAGE_SIZE;
  let stickerSearchEnabled = new Set<StickerSourceId>(STICKER_SOURCES.map((source) => source.id));
  let stickerAnimRaf = 0;
  let runPoseEdit: { clipId: string; poseIndex: number } | null = null;

  const stageDrag = {
    mode: "" as "" | "move" | "rotate" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w" | "camera" | "mod-rotate",
    startX: 0,
    startY: 0,
    orig: { x: 0, y: 0, scale: 1, rotation: 0 } as Transform,
    origCam: defaultCamera(),
    moved: false,
    historyPushed: false,
  };

  const timelineDrag = {
    clipId: "" as string,
    mode: "" as "" | "move" | "start" | "end" | "scrub" | "key" | "volume",
    startX: 0,
    origStart: 0,
    origDuration: 0,
    origOffset: 0,
    origKeyT: 0,
    startCanvasX: 0,
    moved: false,
    historyPushed: false,
    seamClip: null as Clip | null,
    seamX: 0,
    seamY: 0,
  };

  const pointers = new Map<number, { x: number; y: number }>();
  let pinchStart = 0;
  let pinchAngle = 0;
  let pinchZoom = 1;
  let pinchScale = 1;
  let pinchRotation = 0;
  let pinchCamRot = 0;

  const libraryDrag = {
    assetId: "" as string,
    active: false,
    pointerId: -1,
    suppressClick: false,
  };

  function duration(): number {
    return projectDuration(project);
  }

  function showVolumeLabel(volume: number, clientX: number, clientY: number): void {
    let label = document.getElementById("volumeDragLabel");
    if (!label) {
      label = document.createElement("div");
      label.id = "volumeDragLabel";
      label.className = "volume-drag-label";
      document.body.append(label);
    }
    label.textContent = `${Math.round(volume * 100)}%`;
    label.style.left = `${clientX + 12}px`;
    label.style.top = `${clientY - 18}px`;
  }

  function hideVolumeLabel(): void {
    document.getElementById("volumeDragLabel")?.remove();
  }

  function toast(message: string): void {
    const el = $("toast");
    el.textContent = message;
    el.classList.remove("hidden");
    window.setTimeout(() => el.classList.add("hidden"), 1800);
  }

  function setSaved(state: "saved" | "saving" | "unsaved"): void {
    $("savedIndicator").textContent = state === "saved" ? "Saved" : state === "saving" ? "Saving…" : "Unsaved";
  }

  function updateUndoButtons(): void {
    button("btnUndo").disabled = !history.canUndo;
    button("btnRedo").disabled = !history.canRedo;
  }

  function pushHistory(): void {
    history.push(project);
    updateUndoButtons();
  }

  function markDirty(recordHistory = false): void {
    if (recordHistory) pushHistory();
    project.updatedAt = Date.now();
    setSaved("unsaved");
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      setSaved("saving");
      void saveProject(project).then(() => setSaved("saved"));
    }, 350);
    cloudUi?.scheduleAutosave();
    $("projectTitleBtn").textContent = project.title;
    $("aspectLabel").textContent = project.aspect === "portrait" ? "9:16" : "16:9";
  }

  async function saveNow(showToast = false): Promise<void> {
    window.clearTimeout(saveTimer);
    setSaved("saving");
    await saveProject(project);
    setSaved("saved");
    if (showToast) toast("Project saved!");
  }

  async function preloadAudio(): Promise<void> {
    const sources = new Set<string>();
    for (const item of project.soundtrack) sources.add(item.src);
    for (const item of project.customSfx) sources.add(item.src);
    for (const track of project.tracks) {
      for (const clip of track.clips) if (clip.audioSrc) sources.add(clip.audioSrc);
    }
    if (project.voiceover) sources.add(project.voiceover.src);
    for (const src of sources) {
      try {
        const buffer = await decodeAudio(audioCtx, src);
        setAudioBuffer(src, buffer);
      } catch {
        /* ignore undecodable audio */
      }
    }
  }

  function showHome(): void {
    pause();
    view = "home";
    $("homeScreen").classList.remove("hidden");
    $("app").classList.add("hidden");
    $("fileMenu").classList.add("hidden");
    void renderHome();
    void cloudUi?.renderHome();
  }

  function showEditor(): void {
    view = "editor";
    $("homeScreen").classList.add("hidden");
    $("app").classList.remove("hidden");
    requestAnimationFrame(() => {
      fitStage();
      renderAll();
    });
  }

  function setProject(next: Project, openEditor = true): void {
    pause();
    normalizeTalksWith(next);
    normalizeLibraryFolders(next);
    project = next;
    rememberProjectSounds();
    rememberProjectStickers();
    void prepareProjectMedia(project).then(() => {
      preloadProject(project, () => renderAll());
      void saveProject(project);
    });
    time = 0;
    selectedClipId = null;
    selectedTrackId = project.tracks[0]?.id ?? null;
    selectedAssetId = project.assets[0]?.id ?? null;
    cameraMode = false;
    $("btnCameraMode").classList.remove("active");
    history.reset();
    resetLipSyncState();
    updateUndoButtons();
    preloadProject(project, () => {
      renderAll();
      requestAnimationFrame(() => renderStage());
    });
    input("talkSensitivity").value = String(project.talkSensitivity);
    $("projectTitleBtn").textContent = project.title;
    $("aspectLabel").textContent = project.aspect === "portrait" ? "9:16" : "16:9";
    void saveProject(project).then(() => setSaved("saved"));
    void preloadAudio().then(() => renderAll());
    if (openEditor) showEditor();
    else renderAll();
  }

  function currentSelection(): { track: Track; clip: Clip } | null {
    return selectedClipId ? findClip(project, selectedClipId) : null;
  }

  function itemTransform(clip: Clip, at = time): Transform {
    return transformAt(clip, at);
  }

  function recordItemTransform(clip: Clip, next: Transform): void {
    upsertTransformKeyframe(clip, time, next, currentInterp);
  }

  function characterDrawingSrc(clip: Clip): string | null {
    const asset = project.assets.find((item) => item.id === clip.assetId);
    return asset?.src ?? null;
  }

  function ensureRun(clip: Clip) {
    if (!clip.run) clip.run = defaultRunCycle();
    if (clip.run.poses.length === 0) {
      const src = characterDrawingSrc(clip);
      if (src) clip.run.poses = [{ id: uid("run"), src }];
    }
    return clip.run;
  }

  function renderRunPanel(hit: { track: Track; clip: Clip }): void {
    const panel = $("runPanel");
    const card = $("runCard");
    const isCharacter = hit.track.kind === "character";
    panel.hidden = !isCharacter;
    if (!isCharacter) return;
    const on = Boolean(hit.clip.run?.enabled);
    const sw = $("runSwitch");
    sw.classList.toggle("on", on);
    sw.setAttribute("aria-checked", on ? "true" : "false");
    card.hidden = !on;
    if (!on) return;
    const run = hit.clip.run!;
    $("runPoseStrip").innerHTML = "";
    run.poses.forEach((pose, index) => {
      const thumb = document.createElement("button");
      thumb.type = "button";
      thumb.className = "run-pose-thumb";
      thumb.dataset.testid = `run-pose-${index}`;
      thumb.title = `Run pose ${index + 1}`;
      const img = document.createElement("img");
      img.src = pose.src;
      img.alt = `Run pose ${index + 1}`;
      thumb.append(img);
      thumb.addEventListener("click", () => openRunPoseStudio(hit.clip.id, index));
      if (run.poses.length > 1) {
        const del = document.createElement("span");
        del.className = "run-pose-delete";
        del.textContent = "×";
        del.dataset.testid = `run-pose-delete-${index}`;
        del.addEventListener("click", (event) => {
          event.stopPropagation();
          pushHistory();
          hit.clip.run!.poses.splice(index, 1);
          markDirty();
          renderAll();
        });
        thumb.append(del);
      }
      $("runPoseStrip").append(thumb);
    });
    const add = document.createElement("button");
    add.type = "button";
    add.className = "run-pose-add";
    add.dataset.testid = "run-pose-add";
    add.textContent = "+";
    add.title = "Draw a new run pose";
    add.addEventListener("click", () => {
      if (run.poses.length >= RUN_POSE_MAX) {
        toast("A run can use up to 6 poses");
        return;
      }
      const src = run.poses[run.poses.length - 1]?.src ?? characterDrawingSrc(hit.clip);
      if (!src) return;
      pushHistory();
      run.poses.push({ id: uid("run"), src });
      markDirty();
      renderAll();
      openRunPoseStudio(hit.clip.id, run.poses.length - 1);
    });
    $("runPoseStrip").append(add);
    $("runCard").querySelectorAll("[data-run-speed]").forEach((el) => {
      el.classList.toggle("active", (el as HTMLElement).dataset.runSpeed === run.speed);
    });
    input("runBounce").checked = Boolean(run.bounce);
  }

  function openRunPoseStudio(clipId: string, poseIndex: number): void {
    const hit = findClip(project, clipId);
    if (!hit?.clip.assetId) return;
    const asset = project.assets.find((item) => item.id === hit.clip.assetId);
    if (!asset) return;
    const run = ensureRun(hit.clip);
    runPoseEdit = { clipId, poseIndex };
    const onionSrc =
      poseIndex > 0
        ? run.poses[poseIndex - 1]?.src ?? asset.src
        : asset.src;
    const loadSrc = run.poses[poseIndex]?.src ?? onionSrc;
    $("drawStudio").classList.remove("hidden");
    $("drawStudio").classList.add("pose-mode");
    $("studioTitle").textContent = `Draw Running Pose ${poseIndex + 1}`;
    $("runPoseBanner").classList.remove("hidden");
    $("runPoseBanner").textContent = "The previous pose is the faint onion skin. Face and mouth stay in place.";
    $("poseDone").classList.remove("hidden");
    $("poseCancel").classList.remove("hidden");
    pad.setTool("pen");
    pad.showMouthGuide = false;
    void pad.loadFromSrc(loadSrc, asset.mouthRig ? { region: asset.mouthRig.region, shapes: asset.mouthRig.shapes } : null).then(() => {
      pad.lastSavedSrc = pad.toDataUrl();
      pad.setOnion(onionSrc, true);
      input("onionToggle").checked = true;
      pad.refreshView();
    });
    editingAssetId = null;
    syncStudioChrome();
  }

  function closeRunPoseStudio(): void {
    runPoseEdit = null;
    pad.showMouthGuide = true;
    pad.setOnion(null, false);
    input("onionToggle").checked = false;
    $("runPoseBanner").classList.add("hidden");
    $("poseDone").classList.add("hidden");
    $("poseCancel").classList.add("hidden");
    $("drawStudio").classList.remove("pose-mode");
    $("studioTitle").textContent = "Drawing Studio";
    $("drawStudio").classList.add("hidden");
    document.querySelectorAll(".tab").forEach((el) => el.classList.remove("active"));
    document.querySelector('.tab[data-tab="library"]')?.classList.add("active");
    document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
    document.querySelector('.tab-panel[data-panel="library"]')?.classList.add("active");
    renderAll();
  }

  function targetTrack(kind: TrackKind): Track {
    const selected = selectedTrackId ? project.tracks.find((track) => track.id === selectedTrackId) : null;
    if (selected && selected.kind === kind) return selected;
    const hit = currentSelection();
    if (hit && hit.track.kind === kind) return hit.track;
    const first = firstTrack(project, kind);
    if (!first) throw new Error(`Missing ${kind} track`);
    return first;
  }

  function ensureCameraClip(): Clip {
    const track = firstTrack(project, "camera");
    if (!track) throw new Error("Missing camera track");
    let clip = track.clips.find((item) => time >= item.start && time < item.start + item.duration);
    if (!clip) {
      clip = makeClip({
        name: "Camera",
        start: 0,
        duration: Math.max(duration(), 2),
        transform: defaultTransform(project),
        cameraKeyframes: [{ t: 0, camera: defaultCamera(), interp: "smooth" }],
      });
      track.clips.push(clip);
    }
    selectedClipId = clip.id;
    selectedTrackId = track.id;
    return clip;
  }

  function currentCamera(): CameraState {
    const track = firstTrack(project, "camera");
    const clip = track?.clips.find((item) => time >= item.start && time < item.start + item.duration);
    return clip ? cameraAtClip(clip, time) : defaultCamera();
  }

  function recordCamera(camera: CameraState, recordHistory = false): void {
    const clip = ensureCameraClip();
    upsertCameraKeyframe(clip, time, camera, currentInterp);
    markDirty(recordHistory);
    renderAll();
  }

  function clipKeys(track: Track, clip: Clip): { t: number; interp: Interp }[] {
    if (track.kind === "camera") return (clip.cameraKeyframes ?? []).map((key) => ({ t: key.t, interp: key.interp }));
    if (track.kind === "character" || track.kind === "prop" || track.kind === "text") {
      return clip.keyframes.map((key) => ({ t: key.t, interp: key.interp }));
    }
    if (track.kind === "voice" || track.kind === "sfx") {
      return volumeKeysOf(clip).map((key) => ({ t: key.t, interp: "smooth" as const }));
    }
    return [];
  }

  function renderLibrary(): void {
    const poseGrid = $("poseGrid");
    const propGrid = $("propGrid");
    const photoGrid = $("photoGrid");
    poseGrid.innerHTML = "";
    propGrid.innerHTML = "";
    photoGrid.innerHTML = "";
    for (const asset of project.assets) {
      const card = makeAssetCard(asset);
      if (asset.kind === "pose") poseGrid.append(card);
      else if (asset.kind === "photo") photoGrid.append(card);
      else if (asset.kind !== "sticker") propGrid.append(card);
    }
    renderStudioLibrary();
  }

  function fillFolderSelect(selectEl: HTMLSelectElement, selected: string, kind: "pose" | "prop"): void {
    const fallback = kind === "prop" ? PROPS_FOLDER : CHARACTERS_FOLDER;
    const names = libraryFolderNames(project);
    selectEl.innerHTML = "";
    for (const name of names) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      selectEl.append(option);
    }
    selectEl.value = names.includes(selected) ? selected : fallback;
  }

  function syncSaveFolderChoices(): void {
    const kind = select("saveKind").value === "prop" ? "prop" : "pose";
    const current = select("saveFolder").value;
    const fallback = kind === "prop" ? PROPS_FOLDER : CHARACTERS_FOLDER;
    const keepCustom = current && !isBuiltInLibraryFolder(current);
    fillFolderSelect(select("saveFolder"), keepCustom ? current : fallback, kind);
  }

  function studioHasUnsavedChanges(): boolean {
    if (pad.layers.length > 0) return true;
    if (savedArtRevision === null) return pad.artRevision > 1 || pad.mouthShapes.length > 0;
    if (pad.artRevision !== savedArtRevision) return true;
    const existing = editingAssetId ? project.assets.find((item) => item.id === editingAssetId) : undefined;
    return Boolean(existing && input("saveName").value.trim() && input("saveName").value.trim() !== existing.name);
  }

  function refreshLibrarySaveLight(): void {
    const saved = savedArtRevision !== null && savedArtRevision === pad.artRevision && Boolean(editingAssetId);
    $("librarySaveLight").classList.toggle("on", saved);
    $("librarySaveStatus").classList.toggle("on", saved);
  }

  function markLibraryDrawingSaved(): void {
    savedArtRevision = pad.artRevision;
    refreshLibrarySaveLight();
  }

  function applyActiveToolSize(): void {
    if (pad.currentTool === "pen") pad.size = penSize;
    if (pad.currentTool === "eraser") pad.size = eraserSize;
  }

  function syncToolSizeButtons(): void {
    $("penSizes").querySelectorAll("button").forEach((item) => {
      item.classList.toggle("active", Number((item as HTMLButtonElement).dataset.size) === penSize);
    });
    $("eraserSizes").querySelectorAll("button").forEach((item) => {
      item.classList.toggle("active", Number((item as HTMLButtonElement).dataset.size) === eraserSize);
    });
  }

  function renderStudioLibrary(): void {
    const studioLibrary = $("studioLibrary");
    releaseNameScrolls(studioLibrary);
    studioLibrary.innerHTML = "";
    normalizeLibraryFolders(project);
    syncSaveFolderChoices();
    for (const folderName of libraryFolderNames(project)) {
      const items = assetsInLibraryFolder(project.assets, folderName);
      const folder = document.createElement("div");
      folder.className = "sfx-folder";
      folder.dataset.testid = `library-folder-${folderName}`;
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "sfx-folder-toggle";
      toggle.dataset.testid = `library-folder-toggle-${folderName}`;
      const open = openLibraryFolders.has(folderName);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      const count = document.createElement("span");
      count.className = "sfx-folder-count";
      count.textContent = String(items.length);
      toggle.append(makeScrollName(folderName, "sfx-folder-name", toggle), count);
      toggle.addEventListener("click", () => {
        if (toggle.dataset.swiped === "1") {
          toggle.dataset.swiped = "";
          return;
        }
        if (openLibraryFolders.has(folderName)) openLibraryFolders.delete(folderName);
        else openLibraryFolders.add(folderName);
        renderStudioLibrary();
      });
      folder.append(toggle);
      if (open) {
        const body = document.createElement("div");
        body.className = "sfx-folder-body";
        if (!isBuiltInLibraryFolder(folderName)) {
          const actions = document.createElement("div");
          actions.className = "studio-folder-actions";
          const rename = document.createElement("button");
          rename.type = "button";
          rename.textContent = "Rename";
          rename.dataset.testid = `rename-library-folder-${folderName}`;
          rename.addEventListener("click", () => openLibraryFolderModal(folderName));
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "Delete";
          remove.dataset.testid = `delete-library-folder-${folderName}`;
          remove.addEventListener("click", () => {
            deletingLibraryFolder = folderName;
            $("deleteLibraryFolderText").textContent = `Delete “${folderName}”? Drawings in it will move back to Characters & Poses or Props.`;
            $("deleteLibraryFolderModal").classList.remove("hidden");
          });
          actions.append(rename, remove);
          body.append(actions);
        }
        if (items.length === 0) {
          const empty = document.createElement("p");
          empty.className = "hint";
          empty.textContent = "Nothing in this folder yet.";
          body.append(empty);
        }
        for (const asset of items) {
          const row = document.createElement("div");
          row.className = "studio-library-item";
          const move = document.createElement("button");
          move.type = "button";
          move.textContent = "Move";
          move.dataset.testid = `move-library-${asset.id}`;
          move.addEventListener("click", () => {
            movingLibraryAssetId = asset.id;
            fillFolderSelect(select("moveLibraryFolder"), asset.category || defaultLibraryFolder(asset.kind) || CHARACTERS_FOLDER, asset.kind === "prop" ? "prop" : "pose");
            $("moveLibraryItemModal").classList.remove("hidden");
          });
          row.append(makeAssetCard(asset, true), move);
          body.append(row);
        }
        folder.append(body);
      }
      studioLibrary.append(folder);
    }
    refreshLibrarySaveLight();
  }

  function openLibraryFolderModal(existing: string | null): void {
    libraryFolderEdit = existing;
    $("libraryFolderModalTitle").textContent = existing ? "Rename folder" : "Add New Folder";
    input("libraryFolderName").value = existing ?? "";
    $("libraryFolderModal").classList.remove("hidden");
    input("libraryFolderName").focus();
  }

  function makeAssetCard(asset: Asset, forStudio = false): HTMLButtonElement {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `asset-card${asset.id === selectedAssetId ? " selected" : ""}`;
    card.dataset.testid = `asset-${asset.name}`;
    card.dataset.assetId = asset.id;
    card.innerHTML = `<img alt="" src="${asset.src}" /><span>${asset.name}</span>`;
    card.addEventListener("click", () => {
      if (libraryDrag.active || libraryDrag.suppressClick) return;
      selectedAssetId = asset.id;
      if (forStudio) {
        editingAssetId = asset.id;
        input("saveName").value = asset.name;
        select("saveKind").value = asset.kind === "prop" ? "prop" : "pose";
        fillFolderSelect(select("saveFolder"), asset.category || defaultLibraryFolder(asset.kind) || CHARACTERS_FOLDER, asset.kind === "prop" ? "prop" : "pose");
        void pad.loadFromSrc(asset.src, asset.mouthRig ? { region: asset.mouthRig.region, shapes: asset.mouthRig.shapes } : null).then(() => {
          markLibraryDrawingSaved();
          renderMouthThumbs();
        });
      }
      renderLibrary();
    });
    if (!forStudio && (asset.kind === "pose" || asset.kind === "prop" || asset.kind === "photo" || asset.kind === "mouth" || asset.kind === "sticker")) {
      card.addEventListener("pointerdown", (event) => startLibraryDrag(event, asset));
    }
    return card;
  }

  function startLibraryDrag(event: PointerEvent, asset: Asset): void {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    selectedAssetId = asset.id;
    libraryDrag.assetId = asset.id;
    libraryDrag.active = false;
    libraryDrag.pointerId = event.pointerId;
    libraryDrag.suppressClick = false;
    const startX = event.clientX;
    const startY = event.clientY;
    const isMouse = event.pointerType === "mouse";
    let holdReady = isMouse;
    let cancelled = false;
    const holdTimer = isMouse
      ? 0
      : window.setTimeout(() => {
          holdReady = true;
        }, 220);
    const beginDrag = (ev: PointerEvent) => {
      libraryDrag.active = true;
      libraryDrag.suppressClick = true;
      const ghost = $("dragGhost");
      ghost.innerHTML = `<img alt="" src="${asset.src}" />`;
      ghost.classList.remove("hidden");
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== libraryDrag.pointerId || cancelled) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!libraryDrag.active) {
        if (!isMouse && Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          cancelled = true;
          libraryDrag.suppressClick = true;
          window.clearTimeout(holdTimer);
          return;
        }
        const horizontal = dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.3;
        const movedEnough = Math.hypot(dx, dy) > 8;
        if ((isMouse && movedEnough) || horizontal || (holdReady && movedEnough)) beginDrag(ev);
      }
      if (libraryDrag.active) {
        ev.preventDefault();
        const ghost = $("dragGhost");
        ghost.style.left = `${ev.clientX}px`;
        ghost.style.top = `${ev.clientY}px`;
      }
    };
    const up = (ev: PointerEvent) => {
      window.clearTimeout(holdTimer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      $("dragGhost").classList.add("hidden");
      if (libraryDrag.active) {
        const frame = $("stageFrame").getBoundingClientRect();
        const timelineRect = timeline.getBoundingClientRect();
        if (ev.clientX >= frame.left && ev.clientX <= frame.right && ev.clientY >= frame.top && ev.clientY <= frame.bottom) {
          const point = canvasPoint(stage, ev);
          const world = screenToWorld(project, time, point.x, point.y);
          if (asset.kind === "sticker") {
            const character = project.tracks.find((track) => track.kind === "character" && !track.locked);
            if (character) selectedTrackId = character.id;
          }
          placeAssetAt(asset, world.x, world.y);
        } else if (
          asset.kind === "sticker" &&
          ev.clientX >= timelineRect.left &&
          ev.clientX <= timelineRect.right &&
          ev.clientY >= timelineRect.top &&
          ev.clientY <= timelineRect.bottom
        ) {
          dropStickerOnTimeline(asset, ev);
        }
      }
      window.setTimeout(() => {
        libraryDrag.active = false;
        libraryDrag.suppressClick = false;
      }, 0);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function bindScrollSliders(): void {
    attachScrollSlider($("homeLibrary"), "home-library-scroll-slider");
    attachScrollSlider($("leftPanel"), "library-scroll-slider");
    attachScrollSlider($("rightPanel"), "inspector-scroll-slider");
    attachScrollSlider($("studioTools"), "studio-scroll-slider");
    attachScrollSlider($("settingsCard"), "settings-scroll-slider");
    attachScrollSlider($("timelineScroll"), "timeline-scroll-slider");
    syncAllScrollSliders();
  }

  function customCategoryName(sound: CustomSfx): string {
    return sound.category?.trim() || MY_SOUNDS;
  }

  function allSoundCategories(): string[] {
    const names = [...SOUND_CATEGORIES.map((category) => category.name), MY_SOUNDS, ...deviceCategories, ...(project.customCategories ?? [])];
    for (const sound of deviceSounds) names.push(customCategoryName(sound));
    return [...new Set(names)];
  }

  function soundsInCategory(category: string): { id: string; name: string; src: string; duration: number; custom: boolean }[] {
    const builtIn = LIBRARY_SOUNDS.filter((sound) => sound.category === category).map((sound) => ({
      id: sound.id,
      name: sound.name,
      src: soundFileUrl(sound.file),
      duration: sound.duration,
      custom: false,
    }));
    const custom = deviceSounds
      .filter((sound) => customCategoryName(sound) === category)
      .map((sound) => ({
        id: sound.id,
        name: sound.name,
        src: sound.src,
        duration: sound.duration,
        custom: true,
      }));
    return [...builtIn, ...custom];
  }

  async function persistSoundLibrary(): Promise<void> {
    await saveSoundLibrary({ sounds: deviceSounds, categories: deviceCategories });
  }

  function rememberProjectSounds(): void {
    let changed = false;
    for (const sound of project.customSfx) {
      const category = customCategoryName(sound);
      sound.category = category;
      if (category !== MY_SOUNDS && !SOUND_CATEGORIES.some((item) => item.name === category) && !deviceCategories.includes(category)) {
        deviceCategories.push(category);
        changed = true;
      }
      const existing = deviceSounds.find((item) => item.id === sound.id);
      if (!existing) {
        deviceSounds.push({ ...sound, category });
        changed = true;
      }
    }
    for (const category of project.customCategories ?? []) {
      if (category && !deviceCategories.includes(category) && !SOUND_CATEGORIES.some((item) => item.name === category) && category !== MY_SOUNDS) {
        deviceCategories.push(category);
        changed = true;
      }
    }
    if (changed) void persistSoundLibrary();
  }

  function fillCategorySelect(select: HTMLSelectElement, selected: string, includeNew: boolean): void {
    select.innerHTML = "";
    for (const name of allSoundCategories()) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.append(option);
    }
    if (includeNew) {
      const option = document.createElement("option");
      option.value = "__new__";
      option.textContent = "+ New category";
      select.append(option);
    }
    select.value = allSoundCategories().includes(selected) ? selected : MY_SOUNDS;
  }

  const nameScrollObserver = typeof ResizeObserver === "undefined"
    ? null
    : new ResizeObserver((entries) => {
      for (const entry of entries) {
        const scroller = entry.target as HTMLElement;
        const wrap = scroller.parentElement;
        if (wrap) updateNameFade(wrap, scroller);
      }
    });

  function releaseNameScrolls(list: HTMLElement): void {
    if (!nameScrollObserver) return;
    for (const scroller of list.querySelectorAll<HTMLElement>(".sfx-scroll")) {
      nameScrollObserver.unobserve(scroller);
    }
  }

  function updateNameFade(wrap: HTMLElement, scroller: HTMLElement): void {
    const overflow = scroller.scrollWidth - scroller.clientWidth > 1;
    const atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
    wrap.classList.toggle("is-overflowing", overflow);
    wrap.classList.toggle("is-scrolled-end", !overflow || atEnd);
  }

  function bindNameScroll(wrap: HTMLElement, scroller: HTMLElement, host: HTMLElement): void {
    let startX = 0;
    let startScroll = 0;
    let dragging = false;
    const markSwipe = () => {
      host.dataset.swiped = "1";
    };
    const refresh = () => updateNameFade(wrap, scroller);
    scroller.addEventListener("pointerdown", (event) => {
      startX = event.clientX;
      startScroll = scroller.scrollLeft;
      host.dataset.swiped = "";
      dragging = event.pointerType === "mouse" && event.button === 0;
      if (dragging) scroller.setPointerCapture(event.pointerId);
    });
    scroller.addEventListener("pointermove", (event) => {
      if (Math.abs(event.clientX - startX) > 8 || Math.abs(scroller.scrollLeft - startScroll) > 1) markSwipe();
      if (!dragging) return;
      scroller.scrollLeft = startScroll - (event.clientX - startX);
      event.preventDefault();
    });
    const endDrag = () => {
      if (Math.abs(scroller.scrollLeft - startScroll) > 1) markSwipe();
      dragging = false;
    };
    scroller.addEventListener("pointerup", endDrag);
    scroller.addEventListener("pointercancel", endDrag);
    scroller.addEventListener("scroll", () => {
      if (Math.abs(scroller.scrollLeft - startScroll) > 1) markSwipe();
      refresh();
    });
    scroller.addEventListener("click", (event) => {
      if (host.dataset.swiped !== "1") return;
      event.preventDefault();
      event.stopPropagation();
    });
    scroller.addEventListener("wheel", (event) => {
      if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      scroller.scrollLeft += delta;
      event.preventDefault();
      event.stopPropagation();
    }, { passive: false });
    scroller.addEventListener("dragstart", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    refresh();
    requestAnimationFrame(refresh);
    void document.fonts?.ready.then(refresh);
    nameScrollObserver?.observe(scroller);
  }

  function refreshNameFades(list: HTMLElement): void {
    for (const wrap of list.querySelectorAll<HTMLElement>(".sfx-scroll-wrap")) {
      const scroller = wrap.querySelector<HTMLElement>(".sfx-scroll");
      if (scroller) updateNameFade(wrap, scroller);
    }
  }

  function makeScrollName(text: string, nameClass: string, host: HTMLElement): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "sfx-scroll-wrap";
    const scroller = document.createElement("span");
    scroller.className = "sfx-scroll";
    scroller.dataset.testid = "name-scroll";
    const label = document.createElement("span");
    label.className = nameClass;
    label.textContent = text;
    scroller.append(label);
    wrap.append(scroller);
    bindNameScroll(wrap, scroller, host);
    return wrap;
  }

  function capturePanelScroll(): { panel: number; timelineX: number; timelineY: number } {
    return {
      panel: $("leftPanel").scrollTop,
      timelineX: $("timelineScroll").scrollLeft,
      timelineY: $("timelineScroll").scrollTop,
    };
  }

  function restorePanelScroll(saved: { panel: number; timelineX: number; timelineY: number }): void {
    $("leftPanel").scrollTop = saved.panel;
    $("timelineScroll").scrollLeft = saved.timelineX;
    $("timelineScroll").scrollTop = saved.timelineY;
  }

  function renderSfx(): void {
    const saved = capturePanelScroll();
    const list = $("sfxList");
    releaseNameScrolls(list);
    list.innerHTML = "";
    for (const category of allSoundCategories()) {
      const sounds = soundsInCategory(category);
      if (category !== MY_SOUNDS && sounds.length === 0 && !SOUND_CATEGORIES.some((item) => item.name === category)) continue;
      const folder = document.createElement("div");
      folder.className = "sfx-folder";
      folder.dataset.testid = `sfx-folder-${category}`;
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "sfx-folder-toggle";
      toggle.dataset.testid = `sfx-folder-toggle-${category}`;
      const open = openSoundFolders.has(category);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      const count = document.createElement("span");
      count.className = "sfx-folder-count";
      count.setAttribute("aria-label", `${sounds.length} sound${sounds.length === 1 ? "" : "s"}`);
      count.textContent = String(sounds.length);
      toggle.append(makeScrollName(category, "sfx-folder-name", toggle), count);
      toggle.addEventListener("click", () => {
        if (toggle.dataset.swiped === "1") {
          toggle.dataset.swiped = "";
          return;
        }
        if (openSoundFolders.has(category)) openSoundFolders.delete(category);
        else openSoundFolders.add(category);
        renderSfx();
      });
      folder.append(toggle);
      if (open) {
        const body = document.createElement("div");
        body.className = "sfx-folder-body";
        if (sounds.length === 0) {
          const empty = document.createElement("p");
          empty.className = "hint";
          empty.textContent = "No sounds in this folder yet.";
          body.append(empty);
        }
        for (const sound of sounds) {
          body.append(soundRow(sound));
        }
        folder.append(body);
      }
      list.append(folder);
    }
    refreshNameFades(list);
    restorePanelScroll(saved);
  }

  function soundRow(sound: { id: string; name: string; src: string; duration: number; custom: boolean }): HTMLElement {
    const row = document.createElement("div");
    row.className = "sfx-row";
    row.draggable = true;
    row.dataset.testid = `sfx-row-${sound.id}`;
    const actions = document.createElement("div");
    actions.className = "sfx-row-actions";
    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = "sfx-icon-btn";
    preview.dataset.testid = `preview-sfx-${sound.id}`;
    const playing = previewingSoundId === sound.id;
    preview.textContent = playing ? "■" : "▶";
    preview.title = playing ? "Stop" : "Play";
    preview.setAttribute("aria-label", playing ? `Stop ${sound.name}` : `Play ${sound.name}`);
    preview.addEventListener("click", () => togglePreview(sound.id, sound.src));
    const add = document.createElement("button");
    add.type = "button";
    add.className = "sfx-icon-btn";
    add.textContent = "+";
    add.title = "Add";
    add.setAttribute("aria-label", `Add ${sound.name}`);
    add.dataset.testid = `add-sfx-${sound.id}`;
    add.addEventListener("click", () => {
      openAudioTrackPicker({
        name: sound.name,
        src: sound.src,
        duration: sound.duration,
        sfxId: sound.custom ? "custom" : (sound.id as Clip["sfxId"]),
        customSfxId: sound.custom ? sound.id : undefined,
      });
    });
    actions.append(preview, add);
    const nameScroll = makeScrollName(sound.name, "sfx-name", row);
    nameScroll.addEventListener("pointerdown", () => {
      row.dataset.nameDrag = "1";
      row.draggable = false;
    });
    const restoreRowDrag = () => {
      row.draggable = true;
      window.setTimeout(() => {
        row.dataset.nameDrag = "";
      }, 0);
    };
    nameScroll.addEventListener("pointerup", restoreRowDrag);
    nameScroll.addEventListener("pointercancel", restoreRowDrag);
    row.append(nameScroll, actions);
    if (sound.custom) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "sfx-more sfx-icon-btn";
      more.textContent = "⋯";
      more.title = "Rename, move, or delete";
      more.setAttribute("aria-label", `Edit ${sound.name}`);
      more.dataset.testid = `edit-sfx-${sound.id}`;
      more.addEventListener("click", () => openCustomSoundEditor(sound.id));
      actions.append(more);
      let pressTimer = 0;
      let pressX = 0;
      row.addEventListener("pointerdown", (event) => {
        pressX = event.clientX;
        pressTimer = window.setTimeout(() => openCustomSoundEditor(sound.id), 550);
      });
      const clearPress = () => window.clearTimeout(pressTimer);
      row.addEventListener("pointermove", (event) => {
        if (Math.abs(event.clientX - pressX) > 8) clearPress();
      });
      row.addEventListener("pointerup", clearPress);
      row.addEventListener("pointerleave", clearPress);
      row.addEventListener("pointercancel", clearPress);
    }
    row.addEventListener("dragstart", (event) => {
      if (row.dataset.nameDrag === "1") {
        event.preventDefault();
        return;
      }
      event.dataTransfer?.setData("text/sfx-id", sound.id);
      event.dataTransfer?.setData("text/sfx-custom", sound.custom ? "1" : "0");
    });
    return row;
  }

  function addLibrarySound(sound: { id: string; name: string; src: string; duration: number; custom: boolean }, start = time, track?: Track): void {
    if (sound.custom) {
      const custom = deviceSounds.find((item) => item.id === sound.id);
      if (custom && !project.customSfx.some((item) => item.id === custom.id)) {
        project.customSfx.push({ ...custom });
      }
      if (track) {
        addAudioClipToTrack(track, { name: sound.name, src: sound.src, duration: sound.duration, sfxId: "custom", customSfxId: sound.id }, start);
        return;
      }
      addSfx("custom", sound.name, sound.src, sound.duration, sound.id, start);
      return;
    }
    if (track) {
      addAudioClipToTrack(track, { name: sound.name, src: sound.src, duration: sound.duration, sfxId: sound.id as Clip["sfxId"] }, start);
      return;
    }
    addSfx(sound.id, sound.name, sound.src, sound.duration, undefined, start);
  }

  function openCustomSoundEditor(id: string): void {
    const sound = deviceSounds.find((item) => item.id === id);
    if (!sound) return;
    editingCustomSfxId = id;
    input("sfxEditName").value = sound.name;
    fillCategorySelect(select("sfxEditCategory"), customCategoryName(sound), false);
    $("sfxEditModal").classList.remove("hidden");
  }

  function stickerCategoryName(sticker: LibrarySticker): string {
    return sticker.category?.trim() || MY_STICKERS;
  }

  function allStickerCategories(): string[] {
    const names = [MY_STICKERS, ...STICKER_CATEGORIES.map((category) => category.name), ...deviceStickerCategories, ...(project.stickerCategories ?? [])];
    for (const sticker of [...BUILTIN_STICKERS, ...deviceStickers]) names.push(stickerCategoryName(sticker));
    return [...new Set(names.filter(Boolean))];
  }

  function stickersInCategory(category: string): LibrarySticker[] {
    return [...BUILTIN_STICKERS, ...deviceStickers].filter((sticker) => stickerCategoryName(sticker) === category);
  }

  async function persistStickerLibrary(): Promise<void> {
    await saveStickerLibrary({ stickers: deviceStickers, categories: deviceStickerCategories });
  }

  function rememberProjectStickers(): void {
    let changed = false;
    for (const asset of project.assets) {
      if (asset.kind !== "sticker") continue;
      const category = asset.category?.trim() || MY_STICKERS;
      asset.category = category;
      if (category !== MY_STICKERS && !STICKER_CATEGORIES.some((item) => item.name === category) && !deviceStickerCategories.includes(category)) {
        deviceStickerCategories.push(category);
        changed = true;
      }
      if (!deviceStickers.some((item) => item.id === asset.id) && !BUILTIN_STICKERS.some((item) => item.id === asset.id)) {
        deviceStickers.push({
          id: asset.id,
          name: asset.name,
          category,
          src: asset.src,
          frames: asset.frames,
          frameFps: asset.frameFps,
          animated: asset.animated,
          source: asset.source,
          license: asset.license,
          originalName: asset.originalName,
        });
        changed = true;
      }
    }
    if (changed) void persistStickerLibrary();
  }

  function ensureStickerAsset(sticker: LibrarySticker): Asset {
    const existing = project.assets.find((asset) => asset.id === sticker.id);
    if (existing) {
      existing.name = sticker.name;
      existing.src = sticker.src;
      existing.category = stickerCategoryName(sticker);
      existing.kind = "sticker";
      existing.frames = sticker.frames;
      existing.frameFps = sticker.frameFps;
      existing.animated = sticker.animated;
      existing.source = sticker.source;
      existing.license = sticker.license;
      existing.originalName = sticker.originalName;
      return existing;
    }
    const asset: Asset = {
      id: sticker.id,
      name: sticker.name,
      kind: "sticker",
      src: sticker.src,
      category: stickerCategoryName(sticker),
      frames: sticker.frames,
      frameFps: sticker.frameFps,
      animated: sticker.animated,
      source: sticker.source,
      license: sticker.license,
      originalName: sticker.originalName,
    };
    project.assets.push(asset);
    return asset;
  }

  function fillStickerCategorySelect(selectEl: HTMLSelectElement, selected: string, includeNew: boolean): void {
    selectEl.innerHTML = "";
    for (const name of allStickerCategories()) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      selectEl.append(option);
    }
    if (includeNew) {
      const option = document.createElement("option");
      option.value = "__new__";
      option.textContent = "+ New category";
      selectEl.append(option);
    }
    selectEl.value = allStickerCategories().includes(selected) ? selected : MY_STICKERS;
  }

  function renderStickers(): void {
    const saved = capturePanelScroll();
    const empty = $("stickerEmpty");
    const list = $("stickerFolders");
    releaseNameScrolls(list);
    list.innerHTML = "";
    const total = BUILTIN_STICKERS.length + deviceStickers.length;
    empty.classList.toggle("hidden", total > 0);
    if (total === 0) {
      restorePanelScroll(saved);
      return;
    }
    for (const category of allStickerCategories()) {
      const stickers = stickersInCategory(category);
      if (category !== MY_STICKERS && stickers.length === 0 && !STICKER_CATEGORIES.some((item) => item.name === category)) continue;
      const folder = document.createElement("div");
      folder.className = "sfx-folder";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "sfx-folder-toggle";
      toggle.dataset.testid = `sticker-folder-toggle-${category}`;
      const open = openStickerFolders.has(category);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      const count = document.createElement("span");
      count.className = "sfx-folder-count";
      count.textContent = `${stickers.length} sticker${stickers.length === 1 ? "" : "s"}`;
      toggle.append(makeScrollName(category, "sfx-folder-name", toggle), count);
      toggle.addEventListener("click", () => {
        if (toggle.dataset.swiped === "1") {
          toggle.dataset.swiped = "";
          return;
        }
        if (openStickerFolders.has(category)) openStickerFolders.delete(category);
        else openStickerFolders.add(category);
        renderStickers();
      });
      folder.append(toggle);
      if (open) {
        const body = document.createElement("div");
        body.className = "sfx-folder-body";
        if (stickers.length === 0) {
          const hint = document.createElement("p");
          hint.className = "hint";
          hint.textContent = "No stickers in this folder yet.";
          body.append(hint);
        }
        for (const sticker of stickers) body.append(stickerCard(sticker));
        folder.append(body);
      }
      list.append(folder);
    }
    refreshNameFades(list);
    restorePanelScroll(saved);
  }

  function renderStickerCredits(): void {
    const list = $("stickerCreditList");
    const sources = usedStickerSources([...deviceStickers, ...project.assets]);
    list.innerHTML = "";
    $("stickerCreditEmpty").classList.toggle("hidden", sources.length > 0);
    for (const source of sources) {
      const item = document.createElement("li");
      item.textContent = source.credit;
      list.append(item);
    }
    button("copyStickerCredits").disabled = usedStickerSources(project.assets).length === 0;
  }

  function renderStickerSourceChips(): void {
    const row = $("stickerSourceChips");
    row.innerHTML = "";
    for (const source of STICKER_SOURCES) {
      const chip = document.createElement("button");
      chip.type = "button";
      const selected = stickerSearchEnabled.has(source.id);
      chip.textContent = selected ? `✓ ${source.label}` : source.label;
      chip.dataset.testid = `sticker-source-${source.id}`;
      chip.classList.toggle("active", selected);
      chip.setAttribute("aria-pressed", selected ? "true" : "false");
      chip.addEventListener("click", () => {
        if (stickerSearchEnabled.has(source.id)) stickerSearchEnabled.delete(source.id);
        else stickerSearchEnabled.add(source.id);
        if (stickerSearchEnabled.size === 0) stickerSearchEnabled.add(source.id);
        renderStickerSourceChips();
        if (input("stickerSearchInput").value.trim()) void runStickerSearch();
      });
      row.append(chip);
    }
  }

  function renderStickerSearchResults(): void {
    const grid = $("stickerSearchGrid");
    grid.innerHTML = "";
    const page = pageStickerHits(stickerSearchHits, stickerSearchShown);
    for (const hit of page) {
      const tile = document.createElement("div");
      tile.className = "sticker-hit";
      tile.dataset.testid = `sticker-hit-${hit.id}`;
      const img = document.createElement("img");
      img.alt = "";
      img.src = hit.previewUrl;
      const name = document.createElement("strong");
      name.textContent = hit.label;
      const badge = document.createElement("span");
      badge.className = "sticker-source-badge";
      badge.dataset.testid = "sticker-source-badge";
      badge.textContent = hit.sourceLabel;
      const action = document.createElement("button");
      action.type = "button";
      const imported = deviceStickers.some((sticker) => sticker.iconId === hit.id);
      action.textContent = imported ? "Imported" : "Import";
      action.disabled = imported;
      action.dataset.testid = `import-free-sticker-${hit.id}`;
      action.addEventListener("click", () => {
        void importFreeSticker(hit, action);
      });
      tile.append(img, name, badge, action);
      grid.append(tile);
    }
    $("stickerSearchMore").classList.toggle("hidden", stickerSearchShown >= stickerSearchHits.length);
  }

  async function runStickerSearch(): Promise<void> {
    const query = input("stickerSearchInput").value.trim();
    const status = $("stickerSearchStatus");
    stickerSearchShown = STICKER_PAGE_SIZE;
    if (!query) {
      stickerSearchHits = [];
      status.textContent = "Type a word like happy, sad, or ambulance.";
      renderStickerSearchResults();
      return;
    }
    if (!navigator.onLine && !stickerCatalog) {
      stickerSearchHits = [];
      status.textContent = "Stickers need the internet to search. Imported stickers still work offline.";
      renderStickerSearchResults();
      return;
    }
    status.textContent = "Searching…";
    try {
      stickerCatalog = stickerCatalog ?? (await loadStickerCatalog());
      stickerSearchHits = await searchFreeStickers(query, [...stickerSearchEnabled], stickerCatalog);
      status.textContent = stickerSearchHits.length
        ? `${stickerSearchHits.length} sticker${stickerSearchHits.length === 1 ? "" : "s"} found.`
        : "No free stickers matched that word. Try another word.";
    } catch {
      stickerSearchHits = [];
      status.textContent = navigator.onLine
        ? "Could not search free stickers right now. Try again in a moment."
        : "Stickers need the internet to search. Imported stickers still work offline.";
    }
    renderStickerSearchResults();
  }

  async function importFreeSticker(hit: FreeStickerHit, action: HTMLButtonElement): Promise<void> {
    if (deviceStickers.some((sticker) => sticker.iconId === hit.id)) return;
    action.disabled = true;
    action.textContent = "Importing…";
    try {
      const response = await fetch(hit.importUrl);
      if (!response.ok) throw new Error("download failed");
      const source = sourceById(hit.source);
      const category = source?.label ?? "Reactions";
      let src = "";
      let frames: string[] | undefined;
      let frameFps: number | undefined;
      if (hit.animated) {
        const blob = await response.blob();
        src = await blobToDataUrl(blob);
        try {
          const decoded = await decodeAnimatedFrames(blob);
          frames = decoded.frames;
          frameFps = decoded.fps;
        } catch {
          frames = undefined;
        }
      } else {
        const svg = await response.text();
        src = await svgToPngDataUrl(svg, 512);
      }
      if (!deviceStickerCategories.includes(category)) deviceStickerCategories.push(category);
      const sticker: LibrarySticker = {
        id: uid("sticker"),
        name: hit.label,
        category,
        src,
        frames,
        frameFps,
        animated: Boolean(hit.animated && frames && frames.length > 1),
        source: hit.source,
        license: hit.license,
        originalName: hit.name,
        iconId: hit.id,
      };
      deviceStickers.push(sticker);
      project.stickerCategories = [...deviceStickerCategories];
      openStickerFolders.add(category);
      await persistStickerLibrary();
      markDirty();
      renderStickers();
      renderStickerCredits();
      action.textContent = "Imported";
      toast(`Imported ${hit.label}`);
    } catch {
      action.disabled = false;
      action.textContent = "Import";
      toast(navigator.onLine ? "Could not import that sticker" : "Stickers need the internet to import. Try again when you are online.");
    }
  }

  function stickerCard(sticker: LibrarySticker): HTMLElement {
    const card = document.createElement("div");
    card.className = "sticker-card";
    card.dataset.testid = `sticker-${sticker.id}`;
    const img = document.createElement("img");
    img.alt = "";
    img.src = sticker.src;
    const label = document.createElement("span");
    label.textContent = sticker.name;
    card.append(img, label);
    const custom = !BUILTIN_STICKERS.some((item) => item.id === sticker.id);
    if (custom) {
      const more = document.createElement("button");
      more.type = "button";
      more.textContent = "⋯";
      more.title = "Rename, move, or delete";
      more.setAttribute("aria-label", `Edit ${sticker.name}`);
      more.dataset.testid = `edit-sticker-${sticker.id}`;
      more.addEventListener("click", (event) => {
        event.stopPropagation();
        openStickerEditor(sticker.id);
      });
      card.append(more);
      let pressTimer = 0;
      let pressX = 0;
      let pressY = 0;
      card.addEventListener("pointerdown", (event) => {
        if (event.target instanceof HTMLButtonElement) return;
        pressX = event.clientX;
        pressY = event.clientY;
        pressTimer = window.setTimeout(() => openStickerEditor(sticker.id), 550);
      });
      const clearPress = () => window.clearTimeout(pressTimer);
      card.addEventListener("pointermove", (event) => {
        if (Math.hypot(event.clientX - pressX, event.clientY - pressY) > 8) clearPress();
      });
      card.addEventListener("pointerup", clearPress);
      card.addEventListener("pointerleave", clearPress);
      card.addEventListener("pointercancel", clearPress);
    }
    card.addEventListener("click", (event) => {
      if (event.target instanceof HTMLButtonElement) return;
      if (libraryDrag.active || libraryDrag.suppressClick) return;
      placeAssetAt(ensureStickerAsset(sticker));
    });
    card.addEventListener("pointerdown", (event) => {
      if (event.target instanceof HTMLButtonElement) return;
      startLibraryDrag(event, ensureStickerAsset(sticker));
    });
    return card;
  }

  function openStickerEditor(id: string): void {
    const sticker = deviceStickers.find((item) => item.id === id);
    if (!sticker) return;
    editingStickerId = id;
    input("stickerEditName").value = sticker.name;
    fillStickerCategorySelect(select("stickerEditCategory"), stickerCategoryName(sticker), false);
    $("stickerEditModal").classList.remove("hidden");
  }

  function renderPendingRecording(): void {
    const card = $("pendingRecording");
    card.replaceChildren();
    if (!pendingRecording) {
      card.classList.add("hidden");
      return;
    }
    card.classList.remove("hidden");
    const name = document.createElement("strong");
    name.textContent = pendingRecording.name;
    const save = document.createElement("button");
    save.type = "button";
    save.className = "save-action save-to-btn";
    save.textContent = "Save to…";
    save.dataset.testid = "save-recording";
    save.addEventListener("click", () => openSaveRecordingModal());
    const hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = `${pendingRecording.duration.toFixed(1)}s · not saved yet`;
    const previewRow = document.createElement("div");
    previewRow.className = "row preview-row";
    const preview = document.createElement("button");
    preview.type = "button";
    preview.textContent = "Preview";
    preview.dataset.testid = "preview-pending-recording";
    preview.addEventListener("click", () => playSrc(pendingRecording!.src));
    const stop = document.createElement("button");
    stop.type = "button";
    stop.textContent = "Stop";
    stop.dataset.testid = "stop-pending-recording";
    stop.addEventListener("click", () => stopPreview());
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.dataset.testid = "delete-pending-recording";
    remove.addEventListener("click", () => {
      pendingRecording = null;
      renderPendingRecording();
    });
    previewRow.append(preview, stop, remove);
    card.append(name, save, hint, previewRow);
  }

  function renderSoundtrack(): void {
    const saved = capturePanelScroll();
    renderPendingRecording();
    const list = $("soundtrackList");
    list.innerHTML = "";
    if (project.soundtrack.length === 0) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "No soundtrack clips yet. Record a voice or upload audio.";
      list.append(empty);
      restorePanelScroll(saved);
      return;
    }
    for (const item of project.soundtrack) {
      const card = document.createElement("div");
      card.className = "sound-card";
      card.draggable = true;
      card.dataset.testid = `soundtrack-${item.name}`;
      const name = document.createElement("strong");
      name.textContent = item.name;
      card.append(name);
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = `${item.duration.toFixed(1)}s${item.folder ? ` · ${item.folder}` : ""} · drag onto an audio track`;
      card.append(hint);
      const previewRow = document.createElement("div");
      previewRow.className = "row preview-row";
      const preview = document.createElement("button");
      preview.type = "button";
      preview.textContent = "Preview";
      preview.dataset.testid = "preview-soundtrack";
      preview.addEventListener("click", () => playSrc(item.src));
      const stop = document.createElement("button");
      stop.type = "button";
      stop.textContent = "Stop";
      stop.dataset.testid = "stop-soundtrack";
      stop.addEventListener("click", () => stopPreview());
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Delete";
      remove.dataset.testid = "delete-soundtrack";
      remove.addEventListener("click", () => askDeleteSound("soundtrack", item.id, item.name));
      previewRow.append(preview, stop, remove);
      const add = document.createElement("button");
      add.type = "button";
      add.className = "primary";
      add.textContent = "Add into animation timeline";
      add.dataset.testid = "add-soundtrack";
      add.addEventListener("click", () => {
        openAudioTrackPicker({
          name: item.name,
          src: item.src,
          duration: item.duration,
          soundtrackId: item.id,
        });
      });
      const row = document.createElement("div");
      row.className = "row";
      row.append(add);
      card.append(previewRow, row);
      card.addEventListener("dragstart", (event) => {
        event.dataTransfer?.setData("text/soundtrack-id", item.id);
      });
      list.append(card);
    }
    restorePanelScroll(saved);
  }

  function playSrc(src: string): void {
    const saved = capturePanelScroll();
    stopPreview();
    previewAudio = new Audio(src);
    previewAudio.currentTime = 0;
    previewAudio.addEventListener("ended", () => {
      previewingSoundId = null;
      if (view === "editor") renderSfx();
    });
    void previewAudio.play();
    restorePanelScroll(saved);
    requestAnimationFrame(() => restorePanelScroll(saved));
  }

  function togglePreview(id: string, src: string): void {
    if (previewingSoundId === id) {
      previewingSoundId = null;
      stopPreview();
      renderSfx();
      return;
    }
    previewingSoundId = id;
    playSrc(src);
    renderSfx();
  }

  function stopPreview(): void {
    if (!previewAudio) return;
    previewAudio.pause();
    previewAudio.currentTime = 0;
    previewAudio.removeAttribute("src");
    previewAudio.load();
    previewAudio = null;
  }

  function addSfx(id: Clip["sfxId"], name: string, audioSrc?: string, audioDuration?: number, customSfxId?: string, start = time): void {
    const track = targetTrack("sfx");
    if (track.locked) {
      toast("Unlock the track to add clips");
      return;
    }
    pushHistory();
    const clip = makeClip({
      name,
      start,
      duration: audioDuration ?? 0.6,
      sfxId: id,
      audioSrc,
      audioDuration,
      customSfxId,
      transform: defaultTransform(project),
    });
    track.clips.push(clip);
    selectedClipId = clip.id;
    selectedTrackId = track.id;
    markDirty();
    renderAll();
  }

  function audioTracks(): Track[] {
    return project.tracks.filter((track) => track.kind === "voice" || track.kind === "sfx");
  }

  function addAudioClipToTrack(
    track: Track,
    item: { name: string; src: string; duration: number; soundtrackId?: string; sfxId?: Clip["sfxId"]; customSfxId?: string },
    start = time,
  ): void {
    if (track.locked) {
      toast("Unlock the track to add clips");
      return;
    }
    pushHistory();
    const clip = makeClip({
      name: item.name,
      start,
      duration: item.duration,
      audioSrc: item.src,
      audioDuration: item.duration,
      soundtrackId: item.soundtrackId,
      sfxId: item.sfxId,
      customSfxId: item.customSfxId,
      transform: defaultTransform(project),
    });
    track.clips.push(clip);
    selectedClipId = clip.id;
    selectedTrackId = track.id;
    markDirty();
    renderAll();
  }

  function addSoundtrackClip(item: SoundtrackItem, start = time, track?: Track): void {
    addAudioClipToTrack(track ?? targetTrack("voice"), {
      name: item.name,
      src: item.src,
      duration: item.duration,
      soundtrackId: item.id,
    }, start);
  }

  function openAudioTrackPicker(item: { name: string; src: string; duration: number; soundtrackId?: string; sfxId?: Clip["sfxId"]; customSfxId?: string }): void {
    pendingTrackPick = item;
    const box = $("audioTrackChoices");
    box.replaceChildren();
    for (const track of audioTracks()) {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.textContent = track.name;
      choice.dataset.testid = `audio-track-${track.id}`;
      choice.addEventListener("click", () => {
        $("audioTrackModal").classList.add("hidden");
        if (pendingTrackPick) addAudioClipToTrack(track, pendingTrackPick);
        pendingTrackPick = null;
      });
      box.append(choice);
    }
    $("audioTrackModal").classList.remove("hidden");
  }

  function askDeleteSound(kind: "soundtrack" | "sfx", id: string, name: string): void {
    pendingSoundDelete = { kind, id };
    $("deleteSoundText").textContent = `Delete “${name}”?`;
    $("deleteSoundModal").classList.remove("hidden");
  }

  function soundtrackFolderNames(): string[] {
    const names = ["Soundtrack", ...(project.soundtrackFolders ?? [])];
    for (const item of project.soundtrack) {
      if (item.folder && !names.includes(item.folder)) names.push(item.folder);
    }
    return names;
  }

  function openSaveRecordingModal(): void {
    saveRecordingStep = "where";
    renderSaveRecordingChoices();
    $("saveRecordingModal").classList.remove("hidden");
  }

  function renderSaveRecordingChoices(): void {
    const box = $("saveRecordingChoices");
    box.replaceChildren();
    $("saveRecordingNewWrap").classList.add("hidden");
    $("saveRecordingTitle").textContent = saveRecordingStep === "where" ? "Save to…" : "Choose a folder";
    if (saveRecordingStep === "where") {
      for (const [id, label] of [["soundtrack", "Soundtrack"], ["sounds", "Sounds"]] as const) {
        const choice = document.createElement("button");
        choice.type = "button";
        choice.textContent = label;
        choice.dataset.testid = `save-recording-${id}`;
        choice.addEventListener("click", () => {
          saveRecordingTarget = id;
          saveRecordingStep = "folder";
          renderSaveRecordingChoices();
        });
        box.append(choice);
      }
      return;
    }
    const folders = saveRecordingTarget === "soundtrack" ? soundtrackFolderNames() : allSoundCategories();
    for (const folder of folders) {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.textContent = folder;
      choice.dataset.testid = `save-recording-folder-${folder}`;
      choice.addEventListener("click", () => void commitPendingRecording(folder));
      box.append(choice);
    }
    const add = document.createElement("button");
    add.type = "button";
    add.textContent = "+ New folder";
    add.dataset.testid = "save-recording-new-folder";
    add.addEventListener("click", () => {
      $("saveRecordingNewWrap").classList.remove("hidden");
      input("saveRecordingNewName").focus();
    });
    const create = document.createElement("button");
    create.type = "button";
    create.className = "save-action hidden";
    create.textContent = "Save in new folder";
    create.dataset.testid = "save-recording-create-folder";
    create.addEventListener("click", () => void commitPendingRecording("__new__"));
    add.addEventListener("click", () => create.classList.remove("hidden"));
    box.append(add, create);
  }

  async function commitPendingRecording(folder: string): Promise<void> {
    if (!pendingRecording) return;
    const name = input("saveRecordingNewName").value.trim();
    const targetFolder = folder === "__new__" ? name : folder;
    if (!targetFolder) return;
    pushHistory();
    if (saveRecordingTarget === "soundtrack") {
      if (targetFolder !== "Soundtrack") {
        const folders = project.soundtrackFolders ?? [];
        if (!folders.includes(targetFolder)) project.soundtrackFolders = [...folders, targetFolder];
      }
      project.soundtrack.push({ ...pendingRecording, folder: targetFolder });
    } else {
      if (targetFolder !== MY_SOUNDS && !deviceCategories.includes(targetFolder) && !SOUND_CATEGORIES.some((item) => item.name === targetFolder)) {
        deviceCategories.push(targetFolder);
      }
      const sound: CustomSfx = {
        id: uid("sfx"),
        name: pendingRecording.name,
        src: pendingRecording.src,
        duration: pendingRecording.duration,
        category: targetFolder,
      };
      deviceSounds.push(sound);
      project.customSfx.push({ ...sound });
      project.customCategories = [...deviceCategories];
      await persistSoundLibrary();
    }
    pendingRecording = null;
    $("saveRecordingModal").classList.add("hidden");
    input("saveRecordingNewName").value = "";
    markDirty();
    renderSoundtrack();
    renderSfx();
  }

  function placeAssetAt(asset: Asset, x?: number, y?: number): void {
    const selected = selectedTrackId ? project.tracks.find((track) => track.id === selectedTrackId) : null;
    const kind =
      asset.kind === "pose" || asset.kind === "mouth" || ((asset.kind === "photo" || asset.kind === "sticker") && selected?.kind === "character")
        ? "character"
        : "prop";
    const track = targetTrack(kind);
    if (track.locked) {
      toast("Unlock the track to add clips");
      return;
    }
    pushHistory();
    const clip = makeClip({
      name: asset.name,
      start: time,
      duration: 2.4,
      assetId: asset.id,
      transform: defaultTransform(project, {
        x: x ?? project.width / 2,
        y: y ?? project.height / 2 + (kind === "character" ? 40 : 0),
        scale: asset.kind === "photo" || asset.kind === "sticker" ? 0.45 : asset.kind === "pose" ? 1 : 0.8,
      }),
    });
    track.clips.push(clip);
    selectedClipId = clip.id;
    selectedTrackId = track.id;
    markDirty();
    preloadProject(project, () => renderAll());
    renderAll();
  }

  function dropStickerOnTimeline(asset: Asset, event: PointerEvent): void {
    const rect = timeline.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * timelineCssWidth;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * timelineCssHeight;
    if (y < HEADER_H || inLabelColumn(x)) return;
    const track = project.tracks[Math.floor((y - HEADER_H) / ROW_H)];
    if (!track || track.kind !== "character") {
      toast("Drop the sticker on a character track");
      return;
    }
    if (track.locked) {
      toast("Unlock the track to add clips");
      return;
    }
    const at = clamp((x - LABEL_W) / pxPerSec, 0, duration());
    selectedTrackId = track.id;
    time = at;
    placeAssetAt(asset);
  }

  function placeSelectedAsset(): void {
    const asset = project.assets.find((item) => item.id === selectedAssetId);
    if (!asset) return;
    placeAssetAt(asset);
  }

  function selectedLockTrack(): Track | null {
    const hit = currentSelection();
    if (hit) return hit.track;
    if (!selectedTrackId) return null;
    return project.tracks.find((track) => track.id === selectedTrackId) ?? null;
  }

  function syncLockButton(): void {
    const track = selectedLockTrack();
    const locked = Boolean(track?.locked);
    button("btnToggleLock").disabled = !track;
    $("lockIconOpen").classList.toggle("hidden", locked);
    $("lockIconClosed").classList.toggle("hidden", !locked);
    const label = !track ? "Lock track" : locked ? "Unlock track" : "Lock track";
    button("btnToggleLock").title = label;
    button("btnToggleLock").setAttribute("aria-label", label);
    button("btnToggleLock").setAttribute("aria-pressed", locked ? "true" : "false");
  }

  function renderInspector(): void {
    const hit = currentSelection();
    syncLockButton();
    $("selectionEmpty").hidden = Boolean(hit);
    $("inspector").hidden = !hit;
    if (!hit) return;
    input("clipName").value = hit.clip.name;
    $("textFields").hidden = hit.track.kind !== "text";
    const visual = hit.track.kind === "character" || hit.track.kind === "prop" || hit.track.kind === "text";
    $("itemResetRow").hidden = !visual;
    $("resetCamLevel").hidden = hit.track.kind !== "camera";
    if (hit.track.kind === "text") {
      input("clipText").value = hit.clip.text ?? "";
      select("clipTextStyle").value = hit.clip.textStyle ?? "comic";
    }
    $("interpSmooth").classList.toggle("active", currentInterp === "smooth");
    $("interpSnap").classList.toggle("active", currentInterp === "snap");
    renderRunPanel(hit);
    $("keyframePanel").hidden = false;
    const list = $("keyframeList");
    list.innerHTML = "";
    for (const key of clipKeys(hit.track, hit.clip)) {
      const row = document.createElement("div");
      row.className = "key-row";
      row.innerHTML = `<span>${(hit.clip.start + key.t).toFixed(2)}s · ${key.interp === "snap" ? "Snap" : "Glide"}</span>`;
      const jump = document.createElement("button");
      jump.type = "button";
      jump.textContent = "Jump";
      jump.dataset.testid = "jump-keyframe";
      jump.addEventListener("click", () => {
        time = hit.clip.start + key.t;
        renderAll();
      });
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "Delete";
      del.dataset.testid = "delete-listed-keyframe";
      del.addEventListener("click", () => deleteKeyframeAt(hit.clip.start + key.t));
      row.append(jump, del);
      if (hit.track.kind === "camera") {
        const glide = document.createElement("button");
        glide.type = "button";
        glide.textContent = "Smooth Glide";
        glide.addEventListener("click", () => {
          time = hit.clip.start + key.t;
          currentInterp = "smooth";
          applyInterpToNearbyKey();
        });
        const snap = document.createElement("button");
        snap.type = "button";
        snap.textContent = "Instant Snap";
        snap.addEventListener("click", () => {
          time = hit.clip.start + key.t;
          currentInterp = "snap";
          applyInterpToNearbyKey();
        });
        const level = document.createElement("button");
        level.type = "button";
        level.textContent = "Reset Level (0°)";
        level.dataset.testid = "reset-level-key";
        level.addEventListener("click", () => {
          time = hit.clip.start + key.t;
          resetCameraLevel();
        });
        row.append(glide, snap, level);
      }
      list.append(row);
    }
  }

  function drawPadlock(ctx: CanvasRenderingContext2D, x: number, y: number, locked: boolean, color: string): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (locked) {
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 8, 16, 12, 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 5, y + 8);
      ctx.lineTo(x + 5, y + 4.4);
      ctx.arc(x + 9, y + 4.4, 4, Math.PI, 0);
      ctx.lineTo(x + 13, y + 8);
      ctx.stroke();
      ctx.fillStyle = document.documentElement.dataset.theme === "dark" ? "#0b1a2e" : "#ffffff";
      ctx.beginPath();
      ctx.arc(x + 9, y + 13.4, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 8, 16, 12, 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 5, y + 8);
      ctx.lineTo(x + 5, y + 3.6);
      ctx.arc(x + 9.4, y + 3.6, 4.2, Math.PI, Math.PI * 0.08);
      ctx.stroke();
    }
    ctx.restore();
  }

  function trackMenuMark(track: Track): string {
    if (track.kind === "character") return "▾";
    return canAddTrack(project, track.kind) || tracksOfKind(project, track.kind).length > 1 ? "▾" : "+";
  }

  function paintTrackLabel(
    ctx: CanvasRenderingContext2D,
    track: Track,
    y: number,
    colors: { label: string },
  ): void {
    const talking = track.kind === "voice" ? charactersTalkingWith(project, track.id) : [];
    ctx.fillStyle = colors.label;
    ctx.font = '12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(track.name, 32, talking.length ? y + 17 : y + 24, LABEL_W - 58);
    if (!talking.length) return;
    ctx.globalAlpha = 0.78;
    ctx.font = '10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(talking.join(", "), 32, y + 32, LABEL_W - 58);
    ctx.globalAlpha = track.locked ? 0.72 : 1;
  }

  function paintLockedTrack(ctx: CanvasRenderingContext2D, y: number, width: number): void {
    const dark = document.documentElement.dataset.theme === "dark";
    ctx.save();
    ctx.fillStyle = dark ? "rgba(4, 10, 20, 0.34)" : "rgba(23, 50, 77, 0.10)";
    ctx.fillRect(0, y, width, ROW_H);
    ctx.beginPath();
    ctx.rect(0, y, width, ROW_H);
    ctx.clip();
    ctx.strokeStyle = dark ? "rgba(232, 212, 139, 0.18)" : "rgba(23, 50, 77, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -ROW_H; x < width + ROW_H; x += 9) {
      ctx.moveTo(x, y + ROW_H);
      ctx.lineTo(x + ROW_H, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function hideTimelineTip(): void {
    $("timelineTip").classList.add("hidden");
    timeline.removeAttribute("title");
  }

  function showTimelineTip(text: string, clientY: number): void {
    const tip = $("timelineTip");
    tip.textContent = text;
    tip.classList.remove("hidden");
    const rect = timeline.getBoundingClientRect();
    const left = Math.min(window.innerWidth - 120, rect.left + LABEL_W + 10);
    const top = Math.max(8, clientY - 14);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    timeline.title = text;
  }

  function volumeDotPoint(keyT: number, volume: number, x: number, y: number, clipWidth: number, clipDuration: number): { x: number; y: number } {
    const top = y + 8;
    const bottom = y + ROW_H - 8;
    return {
      x: volumeDotDrawX(x, clipWidth, keyT, clipDuration, pxPerSec),
      y: bottom - (clampVolume(volume) / 1.5) * (bottom - top),
    };
  }

  function paintVolumeLine(ctx: CanvasRenderingContext2D, clip: Clip, x: number, y: number, w: number): void {
    const keys = volumeKeysOf(clip);
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (keys.length === 0) {
      const point = volumeDotPoint(0, 1, x, y, w, clip.duration);
      ctx.moveTo(x + 4, point.y);
      ctx.lineTo(x + w - 4, point.y);
    } else if (keys.length === 1) {
      const point = volumeDotPoint(keys[0]!.t, keys[0]!.volume, x, y, w, clip.duration);
      ctx.moveTo(x + 4, point.y);
      ctx.lineTo(x + w - 4, point.y);
    } else {
      keys.forEach((key, index) => {
        const point = volumeDotPoint(key.t, key.volume, x, y, w, clip.duration);
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
    }
    ctx.stroke();
    for (const key of keys) {
      const point = volumeDotPoint(key.t, key.volume, x, y, w, clip.duration);
      ctx.fillStyle = selectedClipId === clip.id && selectedVolumeT != null && Math.abs(selectedVolumeT - key.t) < 1 / 48 ? "#fff4c2" : "#ffe08a";
      ctx.beginPath();
      ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function clipColor(track: Track, selected: boolean): string {
    if (selected) return "#1f6feb";
    if (track.kind === "sfx") return "#2f9e62";
    if (track.kind === "voice") return "#7a4b2a";
    if (track.kind === "camera") return "#8b5cf6";
    if (track.kind === "text") return "#d97706";
    return "#5b8def";
  }

  function timelineColors(): { bg: string; alt: string; header: string; label: string; ink: string } {
    const dark = document.documentElement.dataset.theme === "dark";
    return dark
      ? { bg: "#0b1a2e", alt: "#0e1c30", header: "#081525", label: "#f4efe4", ink: "#f4efe4" }
      : { bg: "#ffffff", alt: "#eef3f8", header: "#17324d", label: "#334155", ink: "#1b2430" };
  }

  function syncTimelineZoom(): void {
    const slider = input("timelineZoom");
    const scrollWidth = $("timelineScroll").clientWidth;
    if (scrollWidth < LABEL_W + 80) return;
    const visible = scrollWidth - LABEL_W;
    const range = timelineZoomRange(visible);
    slider.min = String(range.min);
    slider.max = String(range.max);
    const next = Math.min(range.max, Math.max(range.min, Number(slider.value) || pxPerSec));
    slider.value = String(next);
    pxPerSec = next;
  }

  function stepFrame(direction: -1 | 1): void {
    if (playing) pause();
    time = clamp(time + direction / project.fps, 0, duration());
    renderStage();
    renderTimeline();
    renderInspector();
  }

  function renderTimeline(): void {
    syncTimelineZoom();
    const tracks = project.tracks;
    const width = Math.max(900, LABEL_W + duration() * pxPerSec + 80);
    const height = HEADER_H + tracks.length * ROW_H + 8;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    timelineCssWidth = width;
    timelineCssHeight = height;
    timeline.width = Math.max(1, Math.round(width * dpr));
    timeline.height = Math.max(1, Math.round(height * dpr));
    timeline.style.width = `${width}px`;
    timeline.style.height = `${height}px`;
    const ctx = timeline.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = timelineColors();
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = colors.header;
    ctx.fillRect(0, 0, width, HEADER_H);
    ctx.fillStyle = "#fff";
    ctx.font = '12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    for (let t = 0; t <= duration() + 0.01; t += 1) {
      const x = LABEL_W + t * pxPerSec;
      ctx.fillText(`${t}s`, x + 4, 18);
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    tracks.forEach((track, index) => {
      const y = HEADER_H + index * ROW_H;
      ctx.fillStyle = index % 2 ? colors.alt : colors.bg;
      ctx.fillRect(0, y, width, ROW_H);
      ctx.fillStyle = colors.label;
      ctx.globalAlpha = track.locked ? 0.72 : 1;
      drawPadlock(ctx, 6, y + 8, Boolean(track.locked), colors.label);
      paintTrackLabel(ctx, track, y, colors);
      ctx.globalAlpha = 1;
      if (track.kind !== "camera") {
        ctx.fillStyle = colors.ink;
        ctx.fillText(trackMenuMark(track), LABEL_W - 22, y + 25);
      }
      for (const clip of track.clips) {
        const x = LABEL_W + clip.start * pxPerSec;
        const w = Math.max(16, clip.duration * pxPerSec);
        ctx.fillStyle = clipColor(track, clip.id === selectedClipId);
        ctx.beginPath();
        ctx.roundRect(x, y + 5, w, ROW_H - 10, 8);
        ctx.fill();
        if ((track.kind === "voice" || track.kind === "sfx") && clip.audioSrc) {
          const buffer = getAudioBuffer(clip.audioSrc);
          if (buffer) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(x, y + 5, w, ROW_H - 10, 8);
            ctx.clip();
            paintWaveform(ctx, buffer, x, y + 6, w, ROW_H - 12, "rgba(255,255,255,0.85)", clip.audioOffset ?? 0, clip.duration);
            ctx.restore();
          }
        }
        ctx.fillStyle = "#fff";
        const runTag = clip.run?.enabled ? " ▶" : "";
        ctx.fillText(`${clip.name}${runTag}`, x + 10, y + 24, w - 18);
        if (track.kind === "voice" || track.kind === "sfx") paintVolumeLine(ctx, clip, x, y, w);
        else {
          for (const key of clipKeys(track, clip)) {
            const kx = x + key.t * pxPerSec;
            ctx.fillStyle = "#ffe08a";
            ctx.beginPath();
            ctx.moveTo(kx, y + 8);
            ctx.lineTo(kx + 5, y + 14);
            ctx.lineTo(kx, y + 20);
            ctx.lineTo(kx - 5, y + 14);
            ctx.closePath();
            ctx.fill();
          }
        }
        if (clip.id === selectedClipId) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x, y + 8, 6, ROW_H - 16);
          ctx.fillRect(x + w - 6, y + 8, 6, ROW_H - 16);
        }
      }
      if (track.locked) {
        paintLockedTrack(ctx, y, width);
        ctx.fillStyle = colors.label;
        ctx.globalAlpha = 0.9;
        drawPadlock(ctx, 7, y + 11, true, colors.label);
        paintTrackLabel(ctx, track, y, colors);
        ctx.globalAlpha = 1;
      }
      for (const seam of adjacentSeams(track)) {
        const sx = LABEL_W + seam.time * pxPerSec;
        ctx.fillStyle = seam.left.transitionOut === "cut" || !seam.left.transitionOut ? "#f0b429" : "#1f6feb";
        ctx.beginPath();
        ctx.arc(sx, y + ROW_H / 2, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#17324d";
        ctx.font = '10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
        ctx.fillText("↔", sx - 6, y + ROW_H / 2 + 3);
      }
    });
    if (snapLine) {
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = snapLine.end ? "#e23b3b" : "#3d8bfd";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(snapLine.x, 0);
      ctx.lineTo(snapLine.x, height);
      ctx.stroke();
      ctx.restore();
    }
    const playX = LABEL_W + time * pxPerSec;
    ctx.strokeStyle = "#e23b3b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, height);
    ctx.stroke();
    ctx.fillStyle = "#e23b3b";
    ctx.beginPath();
    ctx.moveTo(playX - 8, 0);
    ctx.lineTo(playX + 8, 0);
    ctx.lineTo(playX, 12);
    ctx.closePath();
    ctx.fill();
    paintStickyLabels(ctx, colors, height);
  }

  function labelScrollX(): number {
    return $("timelineScroll").scrollLeft;
  }

  function inLabelColumn(x: number): boolean {
    const left = labelScrollX();
    return x >= left && x < left + LABEL_W;
  }

  function paintStickyLabels(
    ctx: CanvasRenderingContext2D,
    colors: { bg: string; alt: string; header: string; label: string; ink: string },
    height: number,
  ): void {
    const sx = labelScrollX();
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, 0, LABEL_W, height);
    ctx.clip();
    ctx.fillStyle = colors.header;
    ctx.fillRect(sx, 0, LABEL_W, HEADER_H);
    project.tracks.forEach((track, index) => {
      const y = HEADER_H + index * ROW_H;
      ctx.fillStyle = index % 2 ? colors.alt : colors.bg;
      ctx.fillRect(sx, y, LABEL_W, ROW_H);
      ctx.save();
      ctx.translate(sx, 0);
      ctx.fillStyle = colors.label;
      ctx.globalAlpha = track.locked ? 0.72 : 1;
      drawPadlock(ctx, 6, y + 8, Boolean(track.locked), colors.label);
      paintTrackLabel(ctx, track, y, colors);
      ctx.globalAlpha = 1;
      if (track.kind !== "camera") {
        ctx.fillStyle = colors.ink;
        ctx.fillText(trackMenuMark(track), LABEL_W - 22, y + 25);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  function fitStage(): void {
    const frame = $("stageFrame");
    const rect = frame.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    const availW = Math.max(80, rect.width - 8);
    const availH = Math.max(80, rect.height - 8);
    const scale = Math.min(availW / project.width, availH / project.height);
    stage.style.width = `${Math.max(40, Math.floor(project.width * scale))}px`;
    stage.style.height = `${Math.max(40, Math.floor(project.height * scale))}px`;
  }

  function stageTime(): number {
    const hit = currentSelection();
    if (
      hit?.clip.run?.enabled &&
      time >= hit.clip.start + hit.clip.duration - 1 / 48 &&
      time <= hit.clip.start + hit.clip.duration + 1 / 24
    ) {
      return hit.clip.start + hit.clip.duration - 1 / 240;
    }
    return time;
  }

  function scheduleStickerAnimation(): void {
    if (stickerAnimRaf || playing || view !== "editor") return;
    const live = project.assets.some((asset) => asset.animated && asset.frames && asset.frames.length > 1);
    if (!live) return;
    const tick = () => {
      stickerAnimRaf = 0;
      if (playing || view !== "editor") return;
      if (!project.assets.some((asset) => asset.animated && asset.frames && asset.frames.length > 1)) return;
      renderStage();
    };
    stickerAnimRaf = requestAnimationFrame(tick);
  }

  function renderStage(): void {
    fitStage();
    renderProject(stage, project, stageTime(), selectedClipId, cameraMode, !playing, true);
    scheduleStickerAnimation();
    $("timeLabel").textContent = formatTime(time);
    $("btnPlayPause").textContent = playing ? "Pause" : "Play";
  }

  function renderAll(): void {
    if (view !== "editor") return;
    const saved = capturePanelScroll();
    renderLibrary();
    renderStickers();
    renderStickerCredits();
    renderSfx();
    renderSoundtrack();
    renderInspector();
    renderTimeline();
    renderStage();
    updateUndoButtons();
    restorePanelScroll(saved);
    requestAnimationFrame(() => {
      restorePanelScroll(saved);
      syncAllScrollSliders();
    });
  }

  function stopLiveAudio(): void {
    while (liveSources.length) {
      const node = liveSources.pop();
      try {
        node?.stop();
      } catch {
        /* already stopped */
      }
    }
  }

  async function startLiveAudio(from: number): Promise<void> {
    stopLiveAudio();
    await audioCtx.resume();
    for (const track of project.tracks.filter((item) => item.kind === "sfx" || item.kind === "voice")) {
      for (const clip of track.clips) {
        if (clip.start + clip.duration < from) continue;
        const when = clip.start - from;
        const mapped = remapOldSfxId(clip.sfxId);
        const library = mapped ? librarySound(mapped) : undefined;
        const src = clip.audioSrc || (library ? soundFileUrl(library.file) : undefined);
        if (src) {
          clip.audioSrc = clip.audioSrc || src;
        }
        if (clip.audioSrc) {
          const buffer = await decodeAudio(audioCtx, clip.audioSrc);
          setAudioBuffer(clip.audioSrc, buffer);
          const source = audioCtx.createBufferSource();
          source.buffer = buffer;
          const gain = audioCtx.createGain();
          source.connect(gain).connect(audioCtx.destination);
          const delay = when < 0 ? -when : 0;
          const startAt = audioCtx.currentTime + Math.max(0, when);
          source.start(
            startAt,
            (clip.audioOffset ?? 0) + delay,
            Math.max(0.02, clip.duration - delay),
          );
          const remain = Math.max(0.02, clip.duration - delay);
          const steps = Math.max(4, Math.ceil(remain * 24));
          for (let i = 0; i <= steps; i += 1) {
            const local = delay + (i / steps) * remain;
            gain.gain.setValueAtTime(clipAudioGain(track, clip, clip.start + local), startAt + (i / steps) * remain);
          }
          liveSources.push(source);
        }
      }
    }
  }

  function keepPlayheadVisible(): void {
    const scroll = $("timelineScroll");
    const playX = LABEL_W + time * pxPerSec;
    const left = scroll.scrollLeft;
    const right = left + scroll.clientWidth;
    if (playX < left + LABEL_W + 48) scroll.scrollLeft = Math.max(0, playX - LABEL_W - 80);
    if (playX > right - 48) scroll.scrollLeft = playX - scroll.clientWidth + 80;
  }

  function play(): void {
    if (playing) return;
    const saved = capturePanelScroll();
    restorePanelScroll(saved);
    const end = duration();
    if (end <= 0) {
      time = 0;
      pause();
      renderAll();
      return;
    }
    playing = true;
    playOffset = time >= end - 1 / 240 ? 0 : time;
    playStarted = performance.now();
    void startLiveAudio(playOffset);
    const tick = () => {
      if (!playing) return;
      time = playOffset + (performance.now() - playStarted) / 1000;
      if (time >= duration()) {
        time = duration();
        pause();
        renderAll();
        return;
      }
      renderStage();
      renderTimeline();
      keepPlayheadVisible();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    renderStage();
  }

  function pause(): void {
    playing = false;
    stopLiveAudio();
    $("btnPlayPause").textContent = "Play";
  }

  function canvasXY(event: PointerEvent | WheelEvent | MouseEvent): { x: number; y: number } {
    const rect = timeline.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * timelineCssWidth,
      y: ((event.clientY - rect.top) / rect.height) * timelineCssHeight,
    };
  }

  function timelineHit(event: PointerEvent | MouseEvent): { clip: Clip | null; track: Track | null; edge: "" | "start" | "end"; keyT: number | null } {
    const { x, y } = canvasXY(event);
    if (y < HEADER_H) return { clip: null, track: null, edge: "", keyT: null };
    const index = Math.floor((y - HEADER_H) / ROW_H);
    const track = project.tracks[index] ?? null;
    if (!track) return { clip: null, track: null, edge: "", keyT: null };
    for (const clip of [...track.clips].reverse()) {
      if (track.kind !== "voice" && track.kind !== "sfx") continue;
      const cx = LABEL_W + clip.start * pxPerSec;
      const cw = Math.max(16, clip.duration * pxPerSec);
      for (const key of volumeKeysOf(clip)) {
        const point = volumeDotPoint(key.t, key.volume, cx, HEADER_H + index * ROW_H, cw, clip.duration);
        if (x >= labelScrollX() && Math.hypot(x - point.x, y - point.y) <= 14) {
          return { clip, track, edge: "", keyT: key.t };
        }
      }
    }
    if (inLabelColumn(x)) return { clip: null, track, edge: "", keyT: null };
    for (const clip of [...track.clips].reverse()) {
      const cx = LABEL_W + clip.start * pxPerSec;
      const cw = Math.max(16, clip.duration * pxPerSec);
      if (x < cx || x > cx + cw) continue;
      const edge = x - cx < HANDLE_W ? "start" : cx + cw - x < HANDLE_W ? "end" : "";
      if (edge) return { clip, track, edge, keyT: null };
    }
    for (const clip of [...track.clips].reverse()) {
      const cx = LABEL_W + clip.start * pxPerSec;
      const cw = Math.max(16, clip.duration * pxPerSec);
      if (track.kind === "voice" || track.kind === "sfx") {
        for (const key of volumeKeysOf(clip)) {
          const point = volumeDotPoint(key.t, key.volume, cx, HEADER_H + index * ROW_H, cw, clip.duration);
          if (Math.hypot(x - point.x, y - point.y) <= 14) return { clip, track, edge: "", keyT: key.t };
        }
      } else {
        for (const key of clipKeys(track, clip)) {
          const kx = cx + key.t * pxPerSec;
          if (Math.abs(x - kx) <= 8 && y >= HEADER_H + index * ROW_H && y <= HEADER_H + (index + 1) * ROW_H) {
            return { clip, track, edge: "", keyT: key.t };
          }
        }
      }
      if (x >= cx && x <= cx + cw) return { clip, track, edge: "", keyT: null };
    }
    return { clip: null, track, edge: "", keyT: null };
  }

  function nearPlayhead(x: number): boolean {
    return Math.abs(x - (LABEL_W + time * pxPerSec)) <= PLAYHEAD_GRAB;
  }

  function snapTargets(ignoreClipId?: string): { t: number; end: boolean }[] {
    const targets: { t: number; end: boolean }[] = [{ t: time, end: false }, { t: duration(), end: true }];
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        if (clip.id === ignoreClipId) continue;
        targets.push({ t: clip.start, end: false }, { t: clip.start + clip.duration, end: Math.abs(clip.start + clip.duration - duration()) < 1 / 48 });
        for (const key of clipKeys(track, clip)) targets.push({ t: clip.start + key.t, end: false });
      }
    }
    return targets;
  }

  function snapTime(value: number, ignoreClipId?: string): number {
    const threshold = snapThresholdSeconds(SNAP_PX, pxPerSec);
    let best = value;
    let bestDist = threshold;
    snapLine = null;
    for (const target of snapTargets(ignoreClipId)) {
      const dist = Math.abs(value - target.t);
      if (dist <= bestDist) {
        best = target.t;
        bestDist = dist;
        snapLine = { x: LABEL_W + target.t * pxPerSec, end: target.end };
      }
    }
    return best;
  }

  function eraseSelected(): void {
    const hit = currentSelection();
    if (!hit) return;
    if (hit.track.locked) {
      toast("This track is locked");
      return;
    }
    pushHistory();
    hit.track.clips = hit.track.clips.filter((clip) => clip.id !== hit.clip.id);
    selectedClipId = null;
    markDirty();
    renderAll();
  }

  function autoScrollTimeline(clientX: number): void {
    const scroll = $("timelineScroll");
    const rect = scroll.getBoundingClientRect();
    if (clientX > rect.right - 36) scroll.scrollLeft += 18;
    else if (clientX < rect.left + LABEL_W + 12) scroll.scrollLeft = Math.max(0, scroll.scrollLeft - 18);
  }

  function moveClipToTrackUnderPointer(hit: { track: Track; clip: Clip }, event: PointerEvent): void {
    const { y } = canvasXY(event);
    if (y < HEADER_H) return;
    const dest = project.tracks[Math.floor((y - HEADER_H) / ROW_H)];
    if (!dest || dest.id === hit.track.id || dest.locked) return;
    if (!tracksCompatible(hit.track.kind, dest.kind)) return;
    const leftSoundtrack = hit.track.kind === "voice" && dest.kind !== "voice";
    hit.track.clips = hit.track.clips.filter((clip) => clip.id !== hit.clip.id);
    dest.clips.push(hit.clip);
    selectedTrackId = dest.id;
    if (leftSoundtrack) toast("Lip sync only follows Soundtrack rows");
  }

  function addKeyframeAtPlayhead(): void {
    const hit = currentSelection();
    if (!hit) {
      toast("Select a clip first");
      return;
    }
    if (hit.track.locked) {
      toast("Unlock the track to add a keyframe");
      return;
    }
    if (time < hit.clip.start || time > hit.clip.start + hit.clip.duration) {
      toast("Move the playhead onto the selected clip");
      return;
    }
    pushHistory();
    if (hit.track.kind === "camera") {
      upsertCameraKeyframe(hit.clip, time, cameraAtClip(hit.clip, time), "snap");
    } else if (hit.track.kind === "voice" || hit.track.kind === "sfx") {
      upsertVolumeKeyframe(hit.clip, time - hit.clip.start, volumeAt(hit.clip, time - hit.clip.start));
      selectedVolumeT = time - hit.clip.start;
    } else {
      upsertTransformKeyframe(hit.clip, time, transformAt(hit.clip, time), "snap");
    }
    markDirty();
    renderAll();
  }

  function deleteKeyframeAt(at = time): void {
    const hit = currentSelection();
    if (!hit) return;
    const local = at - hit.clip.start;
    pushHistory();
    if (hit.track.kind === "camera") {
      hit.clip.cameraKeyframes = (hit.clip.cameraKeyframes ?? []).filter((key) => Math.abs(key.t - local) > 1 / 48);
    } else if (hit.track.kind === "voice" || hit.track.kind === "sfx") {
      const target = selectedVolumeT ?? local;
      hit.clip.volumeKeys = volumeKeysOf(hit.clip).filter((key) => Math.abs(key.t - target) > 1 / 48);
      selectedVolumeT = null;
    } else {
      hit.clip.keyframes = hit.clip.keyframes.filter((key) => Math.abs(key.t - local) > 1 / 48);
      if (hit.clip.keyframes.length === 0) {
        hit.clip.keyframes = [{ t: 0, transform: cloneTransform(hit.clip.transform), interp: "smooth" }];
      }
    }
    markDirty();
    renderAll();
  }

  function jumpKeyframe(direction: -1 | 1): void {
    const hit = currentSelection();
    if (!hit) return;
    const stops = trackNavStops(hit.track);
    const next = nextTrackStop(stops, time, direction);
    if (next == null) return;
    time = next;
    const landed = clipAtTrackTime(hit.track, time);
    if (landed) {
      selectedClipId = landed.id;
      selectedTrackId = hit.track.id;
    }
    renderAll();
  }

  function splitSelected(): void {
    const hit = currentSelection();
    if (!hit) return;
    if (hit.track.locked) {
      toast("This track is locked");
      return;
    }
    const clip = hit.clip;
    if (time <= clip.start + 1 / 24 || time >= clip.start + clip.duration - 1 / 24) return;
    pushHistory();
    const local = time - clip.start;
    const right = structuredClone(clip);
    right.id = uid("clip");
    right.start = time;
    right.duration = clip.duration - local;
    right.audioOffset = (clip.audioOffset ?? 0) + local;
    if (hit.track.kind === "camera") {
      const parts = splitCameraKeys(clip, local);
      clip.cameraKeyframes = parts.left;
      right.cameraKeyframes = parts.right;
    } else if (hit.track.kind === "character" || hit.track.kind === "prop" || hit.track.kind === "text") {
      const runParts = splitRunCycle(clip, local);
      const parts = splitTransformKeys(clip, local);
      clip.keyframes = parts.left;
      right.keyframes = parts.right;
      if (runParts.left) clip.run = runParts.left;
      if (runParts.right) right.run = runParts.right;
      clip.transform = cloneTransform(transformAt(clip, clip.start));
      right.transform = cloneTransform(transformAt(right, right.start));
    }
    clip.duration = local;
    hit.track.clips.push(right);
    syncTouchingStarts(hit.track);
    selectedClipId = right.id;
    markDirty();
    renderAll();
  }

  function resetCameraLevel(): void {
    const camera = currentCamera();
    camera.rotation = 0;
    recordCamera(camera, true);
  }

  function resetCameraView(): void {
    cameraMode = true;
    $("btnCameraMode").classList.add("active");
    recordCamera(defaultCamera(), true);
  }

  function resetItemRotation(): void {
    const hit = currentSelection();
    if (!hit) return;
    pushHistory();
    const next = cloneTransform(itemTransform(hit.clip, time));
    next.rotation = 0;
    recordItemTransform(hit.clip, next);
    markDirty();
    renderAll();
  }

  function resetItemSize(): void {
    const hit = currentSelection();
    if (!hit) return;
    pushHistory();
    const next = cloneTransform(itemTransform(hit.clip, time));
    next.scale = 1;
    recordItemTransform(hit.clip, next);
    markDirty();
    renderAll();
  }

  function bindInspector(): void {
    input("clipName").addEventListener("change", () => {
      const hit = currentSelection();
      if (!hit) return;
      pushHistory();
      hit.clip.name = input("clipName").value;
      markDirty();
      renderAll();
    });
    input("clipText").addEventListener("change", () => {
      const hit = currentSelection();
      if (!hit) return;
      pushHistory();
      hit.clip.text = input("clipText").value;
      markDirty();
      renderAll();
    });
    select("clipTextStyle").addEventListener("change", () => {
      const hit = currentSelection();
      if (!hit) return;
      pushHistory();
      hit.clip.textStyle = select("clipTextStyle").value as Clip["textStyle"];
      markDirty();
      renderAll();
    });
    $("interpSmooth").addEventListener("click", () => {
      currentInterp = "smooth";
      applyInterpToNearbyKey();
    });
    $("interpSnap").addEventListener("click", () => {
      currentInterp = "snap";
      applyInterpToNearbyKey();
    });
    $("deleteKeyframe").addEventListener("click", () => deleteKeyframeAt());
    $("resetItemRotation").addEventListener("click", resetItemRotation);
    $("resetItemSize").addEventListener("click", resetItemSize);
    $("resetCamLevel").addEventListener("click", resetCameraLevel);
    $("runSwitch").addEventListener("click", () => {
      const hit = currentSelection();
      if (!hit || hit.track.kind !== "character") return;
      pushHistory();
      const run = ensureRun(hit.clip);
      run.enabled = !run.enabled;
      markDirty();
      renderAll();
    });
    $("runCard").querySelectorAll("[data-run-speed]").forEach((el) => {
      el.addEventListener("click", () => {
        const hit = currentSelection();
        if (!hit?.clip.run) return;
        pushHistory();
        hit.clip.run.speed = ((el as HTMLElement).dataset.runSpeed as RunSpeed) || "fast";
        markDirty();
        renderAll();
      });
    });
    input("runBounce").addEventListener("change", () => {
      const hit = currentSelection();
      if (!hit?.clip.run) return;
      pushHistory();
      hit.clip.run.bounce = input("runBounce").checked;
      markDirty();
      renderAll();
    });
  }

  function applyInterpToNearbyKey(): void {
    const hit = currentSelection();
    if (!hit) return;
    const local = time - hit.clip.start;
    pushHistory();
    if (hit.track.kind === "camera") {
      const key = (hit.clip.cameraKeyframes ?? []).find((item) => Math.abs(item.t - local) < 0.08);
      if (key) key.interp = currentInterp;
    } else {
      const key = hit.clip.keyframes.find((item) => Math.abs(item.t - local) < 0.08);
      if (key) key.interp = currentInterp;
    }
    markDirty();
    renderAll();
  }

  function pointerAngle(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  }

  function beginPinch(): void {
    const pts = [...pointers.values()];
    pinchStart = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
    pinchAngle = pointerAngle(pts[0]!, pts[1]!);
    if (cameraMode) {
      const camera = currentCamera();
      pinchZoom = camera.zoom;
      pinchCamRot = camera.rotation ?? 0;
      stageDrag.mode = "camera";
    } else {
      const hit = currentSelection();
      if (!hit) return;
      const transform = itemTransform(hit.clip, time);
      pinchScale = transform.scale;
      pinchRotation = transform.rotation;
      stageDrag.orig = { ...transform };
      stageDrag.mode = "move";
    }
    if (!stageDrag.historyPushed) {
      pushHistory();
      stageDrag.historyPushed = true;
    }
  }

  function closeItemMenu(): void {
    $("itemContextMenu").classList.add("hidden");
    contextClipId = null;
  }

  function placeItemMenu(clientX: number, clientY: number): void {
    const menu = $("itemContextMenu");
    menu.classList.remove("hidden");
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = Math.max(8, Math.min(clientX, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(clientY, window.innerHeight - height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  function openItemMenu(clientX: number, clientY: number, track: Track, clip: Clip): void {
    const now = performance.now();
    if (now - lastMenuOpenAt < 280 && contextClipId === clip.id && !$("itemContextMenu").classList.contains("hidden")) return;
    lastMenuOpenAt = now;
    const asset = clip.assetId ? project.assets.find((item) => item.id === clip.assetId) : null;
    const kind = itemMenuKind(track, clip, asset);
    if (!kind) return;
    selectedClipId = clip.id;
    selectedTrackId = track.id;
    contextClipId = clip.id;
    const menu = $("itemContextMenu");
    menu.replaceChildren();
    if (track.locked) {
      const note = document.createElement("p");
      note.className = "lock-note";
      note.textContent = "🔒 This track is locked";
      menu.append(note);
    }
    for (const action of contextMenuActions(kind)) {
      const item = document.createElement("button");
      item.type = "button";
      item.setAttribute("role", "menuitem");
      item.dataset.testid = `item-menu-${action.id}`;
      item.textContent = action.label;
      item.disabled = Boolean(track.locked);
      item.addEventListener("click", () => {
        closeItemMenu();
        void runItemAction(action.id, track.id, clip.id);
      });
      menu.append(item);
    }
    renderAll();
    placeItemMenu(clientX, clientY);
  }

  function clipById(clipId: string): { track: Track; clip: Clip } | null {
    return findClip(project, clipId);
  }

  async function runItemAction(action: string, trackId: string, clipId: string): Promise<void> {
    const hit = clipById(clipId);
    if (!hit || hit.track.id !== trackId) return;
    if (hit.track.locked) {
      toast("This track is locked");
      return;
    }
    if (action === "delete") {
      selectedClipId = hit.clip.id;
      selectedTrackId = hit.track.id;
      eraseSelected();
      return;
    }
    if (action === "edit") {
      selectedClipId = hit.clip.id;
      selectedTrackId = hit.track.id;
      if (hit.track.kind === "text") {
        renderAll();
        input("clipText").focus();
        input("clipText").select();
        return;
      }
      const asset = project.assets.find((item) => item.id === hit.clip.assetId);
      if (asset && (asset.kind === "pose" || asset.kind === "prop" || asset.kind === "mouth")) openStudio(asset);
      else toast("This drawing cannot be edited here");
      return;
    }
    if (action === "add-volume") {
      const local = Math.min(hit.clip.duration, Math.max(0, time - hit.clip.start));
      pushHistory();
      upsertVolumeKeyframe(hit.clip, local, volumeAt(hit.clip, local));
      selectedVolumeT = local;
      markDirty();
      renderAll();
      return;
    }
    if (action === "reset-volume") {
      pushHistory();
      resetVolume(hit.clip);
      selectedVolumeT = null;
      markDirty();
      renderAll();
      return;
    }
    if (action === "duplicate") {
      pushHistory();
      if (hit.track.kind === "voice" || hit.track.kind === "sfx") {
        const placed = duplicateAudioClip(project, hit.track, hit.clip);
        if (!placed) {
          toast("This track is locked");
          return;
        }
        selectedClipId = placed.clip.id;
        selectedTrackId = placed.track.id;
      } else {
        const copy = duplicateVisualClip(hit.clip);
        hit.track.clips.push(copy);
        selectedClipId = copy.id;
        selectedTrackId = hit.track.id;
      }
      markDirty();
      renderAll();
      return;
    }
    if (action === "replace") {
      replaceClipId = hit.clip.id;
      if (hit.track.kind === "voice" || hit.track.kind === "sfx") openReplaceSound(hit.track, hit.clip);
      else input("replaceImageInput").click();
    }
  }

  function openReplaceSound(track: Track, clip: Clip): void {
    const list = $("replaceSoundList");
    list.replaceChildren();
    const choices: { name: string; apply: () => void }[] = [];
    if (track.kind === "sfx") {
      for (const sound of LIBRARY_SOUNDS) {
        choices.push({
          name: sound.name,
          apply: () => {
            void applyAudioReplace(clip.id, {
              name: sound.name,
              src: soundFileUrl(sound.file),
              duration: sound.duration,
              sfxId: sound.id,
            });
          },
        });
      }
      for (const sound of deviceSounds) {
        choices.push({
          name: sound.name,
          apply: () => {
            if (!project.customSfx.some((item) => item.id === sound.id)) project.customSfx.push({ ...sound });
            void applyAudioReplace(clip.id, {
              name: sound.name,
              src: sound.src,
              duration: sound.duration,
              sfxId: "custom",
              customSfxId: sound.id,
            });
          },
        });
      }
    } else {
      for (const sound of project.soundtrack) {
        choices.push({
          name: sound.name,
          apply: () => {
            void applyAudioReplace(clip.id, {
              name: sound.name,
              src: sound.src,
              duration: sound.duration,
              soundtrackId: sound.id,
            });
          },
        });
      }
    }
    if (!choices.length) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "No other sounds yet. Upload a file to replace this clip.";
      list.append(empty);
    }
    for (const choice of choices) {
      const row = document.createElement("button");
      row.type = "button";
      row.textContent = choice.name;
      row.addEventListener("click", () => {
        $("replaceSoundModal").classList.add("hidden");
        choice.apply();
      });
      list.append(row);
    }
    $("replaceSoundModal").classList.remove("hidden");
  }

  async function applyAudioReplace(
    clipId: string,
    next: { name: string; src: string; duration: number; sfxId?: string; customSfxId?: string; soundtrackId?: string },
  ): Promise<void> {
    const hit = clipById(clipId);
    if (!hit || hit.track.locked) return;
    pushHistory();
    replaceClipAudio(hit.clip, next);
    try {
      const buffer = await decodeAudio(audioCtx, next.src);
      setAudioBuffer(next.src, buffer);
      hit.clip.audioDuration = buffer.duration;
      hit.clip.duration = Math.max(1 / 24, buffer.duration);
    } catch {
      /* keep the listed duration if the file cannot be decoded again */
    }
    markDirty();
    renderAll();
  }

  function cancelItemPress(): void {
    if (itemPressTimer) window.clearTimeout(itemPressTimer);
    itemPressTimer = 0;
    itemPress = null;
  }

  function armItemPress(event: PointerEvent, open: () => void): void {
    cancelItemPress();
    itemPressOpened = false;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    itemPress = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    itemPressTimer = window.setTimeout(() => {
      itemPressTimer = 0;
      itemPressOpened = true;
      open();
    }, 500);
  }

  function trackItemPressMove(event: PointerEvent): void {
    if (!itemPress || itemPress.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - itemPress.x, event.clientY - itemPress.y) > 8) cancelItemPress();
  }

  function finishItemTap(event: PointerEvent, open: () => void): void {
    const press = itemPress;
    const opened = itemPressOpened;
    cancelItemPress();
    itemPressOpened = false;
    if (opened) {
      lastItemTap = null;
      return;
    }
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) {
      lastItemTap = null;
      return;
    }
    const now = performance.now();
    if (
      lastItemTap &&
      now - lastItemTap.t < 320 &&
      Math.hypot(event.clientX - lastItemTap.x, event.clientY - lastItemTap.y) < 16
    ) {
      lastItemTap = null;
      open();
      return;
    }
    lastItemTap = { t: now, x: event.clientX, y: event.clientY };
  }

  function stageItemAt(clientX: number, clientY: number): { track: Track; clip: Clip } | null {
    const rect = stage.getBoundingClientRect();
    const point = {
      x: ((clientX - rect.left) / rect.width) * stage.width,
      y: ((clientY - rect.top) / rect.height) * stage.height,
    };
    const hit = hitTest(project, stageTime(), point.x, point.y, selectedClipId);
    return hit ? { track: hit.track, clip: hit.clip } : null;
  }

  function bindStage(): void {
    stage.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      const hit = stageItemAt(event.clientX, event.clientY);
      if (hit) openItemMenu(event.clientX, event.clientY, hit.track, hit.clip);
    });
    stage.addEventListener("pointerdown", (event) => {
      if (event.button === 2) return;
      closeItemMenu();
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      stageDrag.historyPushed = false;
      if (pointers.size === 2) {
        cancelItemPress();
        beginPinch();
        return;
      }
      armItemPress(event, () => {
        const hit = stageItemAt(event.clientX, event.clientY);
        if (!hit || cameraMode) {
          itemPressOpened = false;
          return;
        }
        stageDrag.mode = "";
        stageDrag.moved = false;
        openItemMenu(event.clientX, event.clientY, hit.track, hit.clip);
      });
      const point = canvasPoint(stage, event);
      const at = stageTime();
      if (cameraMode) {
        stageDrag.mode = modifierHeld(event, shortcuts.rotateModifier) ? "mod-rotate" : "camera";
        stageDrag.startX = event.clientX;
        stageDrag.startY = event.clientY;
        stageDrag.origCam = cloneCamera(currentCamera());
        stageDrag.moved = false;
        return;
      }
      if (selectedClipId && modifierHeld(event, shortcuts.rotateModifier)) {
        const hit = currentSelection();
        if (hit && (hit.track.kind === "character" || hit.track.kind === "prop" || hit.track.kind === "text")) {
          stageDrag.mode = "mod-rotate";
          stageDrag.orig = { ...itemTransform(hit.clip, stageTime()) };
          stageDrag.startX = event.clientX;
          stageDrag.startY = event.clientY;
          stageDrag.moved = false;
          return;
        }
      }
      if (selectedClipId) {
        const handle = hitTestHandle(project, at, selectedClipId, point.x, point.y);
        if (handle) {
          const hit = currentSelection();
          if (!hit) return;
          stageDrag.mode = handle;
          stageDrag.orig = { ...itemTransform(hit.clip, at) };
          stageDrag.startX = point.x;
          stageDrag.startY = point.y;
          stageDrag.moved = false;
          return;
        }
      }
      const hit = hitTest(project, at, point.x, point.y, selectedClipId);
      if (!hit) {
        selectedClipId = null;
        renderAll();
        return;
      }
      selectedClipId = hit.clip.id;
      selectedTrackId = hit.track.id;
      stageDrag.mode = "move";
      stageDrag.orig = { ...itemTransform(hit.clip, at) };
      stageDrag.startX = point.x;
      stageDrag.startY = point.y;
      stageDrag.moved = false;
      renderAll();
    });
    stage.addEventListener("pointermove", (event) => {
      trackItemPressMove(event);
      if (itemPressOpened) return;
      if (pointers.has(event.pointerId)) pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && pinchStart > 0) {
        const pts = [...pointers.values()];
        const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
        const angle = pointerAngle(pts[0]!, pts[1]!);
        const twist = angle - pinchAngle;
        if (cameraMode) {
          const camera = currentCamera();
          camera.zoom = clamp(pinchZoom * (dist / pinchStart), CAM_ZOOM_MIN, CAM_ZOOM_MAX);
          camera.rotation = pinchCamRot + twist;
          const clip = ensureCameraClip();
          upsertCameraKeyframe(clip, time, camera, currentInterp);
          stageDrag.moved = true;
          renderStage();
          renderTimeline();
          return;
        }
        const hit = currentSelection();
        if (!hit) return;
        const next = cloneTransform(stageDrag.orig);
        next.scale = clamp(pinchScale * (dist / pinchStart), 0.12, 8);
        next.rotation = pinchRotation + twist;
        recordItemTransform(hit.clip, next);
        stageDrag.moved = true;
        renderStage();
        renderTimeline();
        return;
      }
      if (!stageDrag.mode) return;
      if (!stageDrag.historyPushed) {
        pushHistory();
        stageDrag.historyPushed = true;
      }
      if (stageDrag.mode === "mod-rotate") {
        const dx = event.clientX - stageDrag.startX;
        if (cameraMode) {
          const camera = cloneCamera(stageDrag.origCam);
          camera.rotation = (stageDrag.origCam.rotation ?? 0) + dx * 0.35;
          const clip = ensureCameraClip();
          upsertCameraKeyframe(clip, time, camera, currentInterp);
        } else {
          const hit = currentSelection();
          if (!hit) return;
          const next = cloneTransform(stageDrag.orig);
          next.rotation = stageDrag.orig.rotation + dx * 0.35;
          recordItemTransform(hit.clip, next);
        }
        stageDrag.moved = true;
        renderStage();
        renderTimeline();
        return;
      }
      const point = canvasPoint(stage, event);
      if (stageDrag.mode === "camera") {
        const camera = cloneCamera(stageDrag.origCam);
        camera.panX = stageDrag.origCam.panX + (event.clientX - stageDrag.startX);
        camera.panY = stageDrag.origCam.panY + (event.clientY - stageDrag.startY);
        stageDrag.moved = true;
        const clip = ensureCameraClip();
        upsertCameraKeyframe(clip, time, camera, currentInterp);
        renderStage();
        renderTimeline();
        return;
      }
      const hit = currentSelection();
      if (!hit) return;
      const at = stageTime();
      const world = screenToWorld(project, at, point.x, point.y);
      const start = screenToWorld(project, at, stageDrag.startX, stageDrag.startY);
      const next = cloneTransform(stageDrag.orig);
      if (stageDrag.mode === "move") {
        next.x = stageDrag.orig.x + (world.x - start.x);
        next.y = stageDrag.orig.y + (world.y - start.y);
      } else if (stageDrag.mode === "rotate") {
        next.rotation = (Math.atan2(world.y - next.y, world.x - next.x) * 180) / Math.PI + 90;
      } else {
        const dist = Math.hypot(world.x - next.x, world.y - next.y);
        const origDist = Math.hypot(start.x - stageDrag.orig.x, start.y - stageDrag.orig.y) || 1;
        next.scale = clamp(stageDrag.orig.scale * (dist / origDist), 0.12, 8);
      }
      stageDrag.moved = true;
      recordItemTransform(hit.clip, next);
      renderStage();
      renderTimeline();
    });
    const end = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinchStart = 0;
      if (stageDrag.moved) markDirty();
      stageDrag.mode = "";
      stageDrag.moved = false;
      stageDrag.historyPushed = false;
      if (event.type === "pointerup") {
        finishItemTap(event, () => {
          const hit = stageItemAt(event.clientX, event.clientY);
          if (hit) openItemMenu(event.clientX, event.clientY, hit.track, hit.clip);
        });
      } else {
        cancelItemPress();
      }
    };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
    stage.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.08 : 0.92;
        if (cameraMode) {
          pushHistory();
          const camera = currentCamera();
          camera.zoom = clamp(camera.zoom * factor, CAM_ZOOM_MIN, CAM_ZOOM_MAX);
          recordCamera(camera);
          return;
        }
        const hit = currentSelection();
        if (!hit || (hit.track.kind !== "character" && hit.track.kind !== "prop" && hit.track.kind !== "text")) return;
        pushHistory();
        const next = cloneTransform(itemTransform(hit.clip, time));
        next.scale = clamp(next.scale * factor, 0.12, 8);
        recordItemTransform(hit.clip, next);
        markDirty();
        renderAll();
      },
      { passive: false },
    );
    stage.addEventListener("dragover", (event) => event.preventDefault());
    stage.addEventListener("drop", (event) => {
      event.preventDefault();
      const id = event.dataTransfer?.getData("text/asset-id");
      const asset = project.assets.find((item) => item.id === id);
      if (!asset) return;
      const point = canvasPoint(stage, event);
      const world = screenToWorld(project, time, point.x, point.y);
      placeAssetAt(asset, world.x, world.y);
    });
  }

  function trackIndexAt(y: number): number {
    return Math.floor((y - HEADER_H) / ROW_H);
  }

  function addTalksWithChoices(menu: HTMLElement, track: Track): void {
    const heading = document.createElement("div");
    heading.className = "track-menu-heading";
    heading.textContent = "Talks with";
    menu.append(heading);
    const current = talksWithOf(track);
    const voices = tracksOfKind(project, "voice");
    const choices: { value: string; label: string; testid: string }[] = [
      ...voices.map((voice, index) => ({
        value: voice.id,
        label: voiceTrackLabel(voice, index + 1),
        testid: `talks-with-${voice.id}`,
      })),
      { value: TALKS_WITH_ALL, label: "All soundtracks", testid: "talks-with-all" },
      { value: TALKS_WITH_NONE, label: "Nobody", testid: "talks-with-none" },
    ];
    for (const choice of choices) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "track-menu-choice";
      button.dataset.testid = choice.testid;
      button.setAttribute("aria-checked", choice.value === current ? "true" : "false");
      button.setAttribute("role", "menuitemradio");
      const mark = document.createElement("span");
      mark.className = "track-menu-check";
      mark.textContent = choice.value === current ? "✓" : "";
      const label = document.createElement("span");
      label.textContent = choice.label;
      button.append(mark, label);
      button.addEventListener("click", () => {
        if (track.locked) {
          toast("This track is locked");
          return;
        }
        pushHistory();
        track.talksWith = choice.value;
        menu.classList.add("hidden");
        markDirty();
        renderAll();
      });
      menu.append(button);
    }
  }

  function openTrackMenu(track: Track, clientX: number, clientY: number): void {
    const menu = $("trackMenu");
    menu.innerHTML = "";
    menu.setAttribute("role", "menu");
    if (track.kind === "character") addTalksWithChoices(menu, track);
    if (canAddTrack(project, track.kind)) {
      const add = document.createElement("button");
      add.type = "button";
      add.textContent = `Add additional ${trackLabel(track.kind)}`;
      add.dataset.testid = "add-track";
      add.addEventListener("click", () => {
        pushHistory();
        const count = tracksOfKind(project, track.kind).length + 1;
        const created = makeTrack(track.kind, count);
        const lastIndex = project.tracks.map((item) => item.kind).lastIndexOf(track.kind);
        project.tracks.splice(lastIndex + 1, 0, created);
        selectedTrackId = created.id;
        menu.classList.add("hidden");
        markDirty();
        renderAll();
      });
      menu.append(add);
    }
    if (tracksOfKind(project, track.kind).length > 1 && track.kind !== "camera") {
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "Delete this track";
      del.dataset.testid = "delete-track";
      del.addEventListener("click", () => {
        pushHistory();
        project.tracks = project.tracks.filter((item) => item.id !== track.id);
        if (track.kind === "voice") fallbackTalksWithAfterVoiceDelete(project, track.id);
        if (selectedTrackId === track.id) selectedTrackId = firstTrack(project, track.kind)?.id ?? null;
        menu.classList.add("hidden");
        markDirty();
        renderAll();
      });
      menu.append(del);
    }
    if (!menu.childElementCount) return;
    menu.classList.remove("hidden");
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = Math.max(8, Math.min(clientX, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(clientY, window.innerHeight - height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  function openTransitionPopover(clip: Clip, clientX: number, clientY: number): void {
    transitionClipId = clip.id;
    const pop = $("transitionPopover");
    pop.style.left = `${clientX}px`;
    pop.style.top = `${clientY}px`;
    pop.classList.remove("hidden");
  }

  function startEdgeScroll(clientX: number): void {
    const scroll = $("timelineScroll");
    const rect = scroll.getBoundingClientRect();
    const edge = 48;
    if (clientX > rect.right - edge) playheadEdgeDir = Math.min(18, (clientX - (rect.right - edge)) * 0.4);
    else if (clientX < rect.left + edge) playheadEdgeDir = -Math.min(18, (rect.left + edge - clientX) * 0.4);
    else playheadEdgeDir = 0;
    if (playheadEdgeDir !== 0 && !autoScrollRaf) {
      const tick = () => {
        if (playheadEdgeDir === 0) {
          autoScrollRaf = 0;
          return;
        }
        scroll.scrollLeft += playheadEdgeDir;
        autoScrollRaf = requestAnimationFrame(tick);
      };
      autoScrollRaf = requestAnimationFrame(tick);
    }
  }

  function bindTimeline(): void {
    timeline.style.touchAction = "none";
    timeline.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      const hit = timelineHit(event);
      if (hit.clip && hit.track) openItemMenu(event.clientX, event.clientY, hit.track, hit.clip);
    });
    timeline.addEventListener("pointerdown", (event) => {
      if (event.button === 2) return;
      closeItemMenu();
      hideTimelineTip();
      $("transitionPopover").classList.add("hidden");
      $("trackMenu").classList.add("hidden");
      try {
        timeline.setPointerCapture(event.pointerId);
      } catch {
        /* Some tablet browsers reject capture; window listeners still track the drag. */
      }
      armItemPress(event, () => {
        const hit = timelineHit(event);
        if (!hit.clip || !hit.track) {
          itemPressOpened = false;
          return;
        }
        timelineDrag.mode = "";
        timelineDrag.moved = false;
        openItemMenu(event.clientX, event.clientY, hit.track, hit.clip);
      });
      const { x, y } = canvasXY(event);
      if (y >= HEADER_H) {
        const index = trackIndexAt(y);
        const track = project.tracks[index];
        if (track && inLabelColumn(x) && x - labelScrollX() < 36) {
          pushHistory();
          track.locked = !track.locked;
          markDirty();
          renderAll();
          return;
        }
        if (track && track.kind !== "camera" && inLabelColumn(x) && x - labelScrollX() > LABEL_W - 36) {
          openTrackMenu(track, event.clientX, event.clientY);
          return;
        }
        timelineDrag.seamClip = null;
        if (track) {
          for (const seam of adjacentSeams(track)) {
            const sx = LABEL_W + seam.time * pxPerSec;
            const sy = HEADER_H + index * ROW_H + ROW_H / 2;
            if (Math.hypot(x - sx, y - sy) <= 10) {
              timelineDrag.seamClip = seam.left;
              timelineDrag.seamX = event.clientX;
              timelineDrag.seamY = event.clientY;
            }
          }
        }
      }
      const hit = timelineHit(event);
      const edgeHit = Boolean(hit.clip && hit.track && hit.edge);
      const volumeHit = Boolean(hit.keyT != null && hit.track && (hit.track.kind === "voice" || hit.track.kind === "sfx"));
      if (!edgeHit && !volumeHit && (y < HEADER_H || nearPlayhead(x) || inLabelColumn(x))) {
        timelineDrag.mode = "scrub";
        timelineDrag.moved = false;
        time = clamp((Math.max(x, labelScrollX() + LABEL_W) - LABEL_W) / pxPerSec, 0, duration());
        pause();
        renderAll();
        return;
      }
      if (hit.clip && hit.track) {
        selectedClipId = hit.clip.id;
        selectedTrackId = hit.track.id;
        if (hit.track.kind === "camera") {
          cameraMode = true;
          $("btnCameraMode").classList.add("active");
        }
        if (hit.keyT != null && (hit.track.kind === "voice" || hit.track.kind === "sfx")) {
          timelineDrag.mode = "volume";
          timelineDrag.clipId = hit.clip.id;
          timelineDrag.origKeyT = hit.keyT;
          selectedVolumeT = hit.keyT;
          timelineDrag.moved = false;
          timelineDrag.historyPushed = false;
          renderAll();
          return;
        }
        if (hit.keyT != null) {
          timelineDrag.mode = "key";
          timelineDrag.clipId = hit.clip.id;
          timelineDrag.origKeyT = hit.keyT;
          timelineDrag.startX = event.clientX;
          timelineDrag.startCanvasX = canvasXY(event).x;
          timelineDrag.moved = false;
          timelineDrag.historyPushed = false;
          time = hit.clip.start + hit.keyT;
          renderAll();
          return;
        }
        timelineDrag.clipId = hit.clip.id;
        timelineDrag.mode = hit.edge || "move";
        timelineDrag.startX = event.clientX;
        timelineDrag.startCanvasX = canvasXY(event).x;
        timelineDrag.origStart = hit.clip.start;
        timelineDrag.origDuration = hit.clip.duration;
        timelineDrag.origOffset = hit.clip.audioOffset ?? 0;
        timelineDrag.moved = false;
        timelineDrag.historyPushed = false;
        renderAll();
        return;
      }
      selectedClipId = null;
      if (hit.track) selectedTrackId = hit.track.id;
      renderAll();
    });
    timeline.addEventListener("pointermove", (event) => {
      trackItemPressMove(event);
      if (itemPressOpened) return;
      if (!timelineDrag.mode) {
        const { x, y } = canvasXY(event);
        const track = y >= HEADER_H ? project.tracks[trackIndexAt(y)] : undefined;
        if (track && inLabelColumn(x) && x - labelScrollX() < 36) {
          timeline.style.cursor = "pointer";
          showTimelineTip(track.locked ? "Unlock track" : "Lock track", event.clientY);
        } else {
          timeline.style.cursor = "";
          hideTimelineTip();
        }
        return;
      }
      if (timelineDrag.mode === "scrub") {
        startEdgeScroll(event.clientX);
        const { x } = canvasXY(event);
        time = clamp((Math.max(x, labelScrollX() + LABEL_W) - LABEL_W) / pxPerSec, 0, duration());
        renderStage();
        renderTimeline();
        renderInspector();
        return;
      }
      const hit = selectedClipId ? findClip(project, selectedClipId) : null;
      if (!hit) return;
      if (timelineDrag.mode !== "key" && hit.track.locked) return;
      if (!timelineDrag.historyPushed) {
        pushHistory();
        timelineDrag.historyPushed = true;
      }
      pxPerSec = Number(input("timelineZoom").value) || pxPerSec;
      if (timelineDrag.mode === "move") autoScrollTimeline(event.clientX);
      const dx = timelineDragDeltaSeconds(timelineDrag.startCanvasX, canvasXY(event).x, pxPerSec);
      if (Math.abs(event.clientX - timelineDrag.startX) > 3) timelineDrag.moved = true;
      if (timelineDrag.mode === "move") {
        hit.clip.start = Math.max(0, snapTime(timelineDrag.origStart + dx, hit.clip.id));
        moveClipToTrackUnderPointer(hit, event);
      }
      if (timelineDrag.mode === "start") {
        const next = snapTime(timelineDrag.origStart + dx, hit.clip.id);
        trimClipStart(hit.clip, hit.track, next, timelineDrag.origStart, timelineDrag.origDuration, timelineDrag.origOffset);
        if (hit.clip.run?.enabled) syncTouchingStarts(hit.track);
      }
      if (timelineDrag.mode === "end") {
        const maxDur = hit.clip.audioDuration
          ? Math.max(1 / 24, hit.clip.audioDuration - (hit.clip.audioOffset ?? 0))
          : 60;
        const end = snapTime(timelineDrag.origStart + timelineDrag.origDuration + dx, hit.clip.id);
        trimClipEnd(hit.clip, hit.track, end, timelineDrag.origStart, timelineDrag.origDuration, maxDur);
        if (hit.clip.run?.enabled) syncTouchingStarts(hit.track);
      }
      if (timelineDrag.mode === "volume") {
        const { y } = canvasXY(event);
        const row = HEADER_H + project.tracks.findIndex((track) => track.id === hit.track.id) * ROW_H;
        const top = row + 8;
        const bottom = row + ROW_H - 8;
        const volume = clampVolume(((bottom - y) / Math.max(1, bottom - top)) * 1.5);
        const keys = volumeKeysOf(hit.clip);
        const key = keys.find((item) => Math.abs(item.t - timelineDrag.origKeyT) < 1 / 48);
        if (key) key.volume = volume;
        hit.clip.volumeKeys = keys;
        selectedVolumeT = timelineDrag.origKeyT;
        showVolumeLabel(volume, event.clientX, event.clientY);
        markDirty(false);
        renderTimeline();
        return;
      }
      if (timelineDrag.mode === "key") {
        const nextLocal = clamp(snapTime(hit.clip.start + timelineDrag.origKeyT + dx, hit.clip.id) - hit.clip.start, 0, hit.clip.duration);
        if (hit.track.kind === "camera") {
          const key = (hit.clip.cameraKeyframes ?? []).find((item) => Math.abs(item.t - timelineDrag.origKeyT) < 1 / 48);
          if (key) key.t = nextLocal;
          hit.clip.cameraKeyframes?.sort((a, b) => a.t - b.t);
        } else {
          const key = hit.clip.keyframes.find((item) => Math.abs(item.t - timelineDrag.origKeyT) < 1 / 48);
          if (key) key.t = nextLocal;
          hit.clip.keyframes.sort((a, b) => a.t - b.t);
        }
        timelineDrag.origKeyT = nextLocal;
        timelineDrag.startX = event.clientX;
        timelineDrag.startCanvasX = canvasXY(event).x;
      }
      renderTimeline();
      renderStage();
    });
    const end = (event: PointerEvent) => {
      playheadEdgeDir = 0;
      snapLine = null;
      if (timelineDrag.moved && timelineDrag.mode !== "scrub") markDirty();
      const openedByPress = itemPressOpened;
      if (event.type === "pointerup") {
        finishItemTap(event, () => {
          const hit = timelineHit(event);
          if (hit.clip && hit.track) openItemMenu(event.clientX, event.clientY, hit.track, hit.clip);
        });
      } else {
        cancelItemPress();
      }
      if (!openedByPress && !timelineDrag.moved && timelineDrag.seamClip && $("itemContextMenu").classList.contains("hidden")) {
        openTransitionPopover(timelineDrag.seamClip, timelineDrag.seamX, timelineDrag.seamY);
      }
      timelineDrag.mode = "";
      timelineDrag.moved = false;
      timelineDrag.historyPushed = false;
      timelineDrag.seamClip = null;
      hideVolumeLabel();
      renderTimeline();
    };
    timeline.addEventListener("pointerup", end);
    timeline.addEventListener("pointercancel", end);
    timeline.addEventListener("pointerleave", () => {
      timeline.style.cursor = "";
      hideTimelineTip();
    });
    timeline.addEventListener("dragover", (event) => event.preventDefault());
    timeline.addEventListener("drop", (event) => {
      event.preventDefault();
      const rect = timeline.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * timelineCssWidth;
      const at = clamp((x - LABEL_W) / pxPerSec, 0, duration());
      const sfxId = event.dataTransfer?.getData("text/sfx-id");
      if (sfxId) {
        const custom = event.dataTransfer?.getData("text/sfx-custom") === "1";
        const y = ((event.clientY - rect.top) / rect.height) * timelineCssHeight;
        const track = y >= HEADER_H ? project.tracks[Math.floor((y - HEADER_H) / ROW_H)] : undefined;
        const audioTrack = track && (track.kind === "voice" || track.kind === "sfx") ? track : undefined;
        if (custom) {
          const sound = deviceSounds.find((entry) => entry.id === sfxId);
          if (sound) addLibrarySound({ id: sound.id, name: sound.name, src: sound.src, duration: sound.duration, custom: true }, at, audioTrack);
          return;
        }
        const sound = librarySound(sfxId);
        if (sound) addLibrarySound({ id: sound.id, name: sound.name, src: soundFileUrl(sound.file), duration: sound.duration, custom: false }, at, audioTrack);
        return;
      }
      const id = event.dataTransfer?.getData("text/soundtrack-id");
      const item = project.soundtrack.find((entry) => entry.id === id);
      if (!item) return;
      const y = ((event.clientY - rect.top) / rect.height) * timelineCssHeight;
      const track = y >= HEADER_H ? project.tracks[Math.floor((y - HEADER_H) / ROW_H)] : undefined;
      addSoundtrackClip(item, at, track && (track.kind === "voice" || track.kind === "sfx") ? track : undefined);
    });
    $("timelineScroll").addEventListener("scroll", () => {
      closeItemMenu();
      renderTimeline();
    });
    $("timelineScroll").addEventListener(
      "wheel",
      (event) => {
        if (modifierHeld(event, shortcuts.timelineScrollModifier) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
          event.preventDefault();
          $("timelineScroll").scrollLeft += event.deltaX || event.deltaY;
        }
      },
      { passive: false },
    );
  }

  function openStudio(asset?: Asset): void {
    if (runPoseEdit) closeRunPoseStudio();
    pad.showMouthGuide = true;
    $("drawStudio").classList.remove("hidden", "pose-mode");
    $("studioTitle").textContent = "Drawing Studio";
    $("poseDone").classList.add("hidden");
    $("poseCancel").classList.add("hidden");
    document.querySelectorAll(".tab").forEach((el) => el.classList.remove("active"));
    document.querySelector('.tab[data-tab="draw"]')?.classList.add("active");
    document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
    document.querySelector('.tab-panel[data-panel="draw"]')?.classList.add("active");
    if (asset) {
      editingAssetId = asset.id;
      input("saveName").value = asset.name;
      select("saveKind").value = asset.kind === "prop" ? "prop" : "pose";
      void pad.loadFromSrc(asset.src, asset.mouthRig ? { region: asset.mouthRig.region, shapes: asset.mouthRig.shapes } : null).then(() => {
        markLibraryDrawingSaved();
      });
    }
    syncStudioChrome();
    renderMouthThumbs();
    renderLibrary();
    requestAnimationFrame(() => {
      pad.refreshView();
      syncAllScrollSliders();
    });
  }

  function syncStudioChrome(): void {
    const tool = pad.currentTool;
    $("toolPen").classList.toggle("active", tool === "pen" && !pad.handMode);
    $("toolEraser").classList.toggle("active", tool === "eraser" && !pad.handMode);
    $("toolFill").classList.toggle("active", tool === "fill" && !pad.handMode);
    $("toolMouth").classList.toggle("active", tool === "lasso" && !pad.handMode);
    $("toolHand").classList.toggle("active", pad.handMode);
    $("drawZoomLabel").textContent = `${pad.zoomPercent}%`;
    button("drawUndo").disabled = !pad.canUndo;
    button("drawRedo").disabled = !pad.canRedo;
    $("saveMouthShape").textContent =
      pad.editingMouthIndex >= 0 ? `Update Mouth #${pad.editingMouthIndex + 1}` : "+ Save Mouth";
    $("toolMouthJump").classList.toggle("active", tool === "lasso");
    applyActiveToolSize();
    syncToolSizeButtons();
    refreshLibrarySaveLight();
    const transform = pad.currentMouthTransform();
    input("mouthOffsetX").value = String(Math.round(transform.offsetX));
    input("mouthOffsetY").value = String(Math.round(transform.offsetY));
    input("mouthScale").value = String(transform.scale);
    input("mouthRotation").value = String(Math.round(transform.rotation));
    const canAdjust = pad.mouthShapes.length > 0 && (pad.editingMouthIndex >= 0 || pad.activeMouthIndex >= 0);
    input("mouthOffsetX").disabled = !canAdjust;
    input("mouthOffsetY").disabled = !canAdjust;
    input("mouthScale").disabled = !canAdjust;
    input("mouthRotation").disabled = !canAdjust;
    button("mouthResetTransform").disabled = !canAdjust;
    button("mouthApplyAll").disabled = pad.mouthShapes.length < 2;
  }

  function renderMouthThumbs(): void {
    const box = $("mouthThumbs");
    box.innerHTML = "";
    pad.mouthShapes.forEach((shape, index) => {
      const thumb = document.createElement("div");
      const editing = index === pad.editingMouthIndex;
      thumb.className = `mouth-thumb${index === pad.activeMouthIndex ? " active" : ""}${editing ? " editing" : ""}`;
      thumb.dataset.testid = `mouth-thumb-${index}`;
      const img = document.createElement("img");
      img.src = shape.src;
      img.alt = shape.name;
      img.title = `Mouth ${index + 1}`;
      const meta = document.createElement("div");
      meta.className = "mouth-card-meta";
      const label = document.createElement("strong");
      label.textContent = editing ? `Editing Mouth #${index + 1}` : `Mouth #${index + 1}`;
      const sound = document.createElement("select");
      sound.className = "mouth-sound";
      sound.dataset.testid = `mouth-sound-${index}`;
      sound.title = "Sound tag for lip-sync";
      for (const option of MOUTH_SOUND_OPTIONS) {
        const item = document.createElement("option");
        item.value = option.value;
        item.textContent = option.label;
        sound.append(item);
      }
      sound.value = shape.sound ?? "auto";
      sound.addEventListener("click", (event) => event.stopPropagation());
      sound.addEventListener("change", (event) => {
        event.stopPropagation();
        pad.setMouthSound(index, sound.value as MouthSoundTag);
      });
      const actions = document.createElement("div");
      actions.className = "mouth-card-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "mouth-btn";
      edit.textContent = "Edit";
      edit.title = `Edit mouth shape ${index + 1}`;
      edit.dataset.testid = `mouth-edit-${index}`;
      edit.addEventListener("click", (event) => {
        event.stopPropagation();
        void pad.editMouthShape(index);
      });
      const del = document.createElement("button");
      del.type = "button";
      del.className = "mouth-delete";
      del.textContent = "Delete ×";
      del.title = "Delete mouth shape";
      del.dataset.testid = `mouth-delete-${index}`;
      del.addEventListener("click", (event) => {
        event.stopPropagation();
        pad.deleteMouthShape(index);
      });
      actions.append(edit, del);
      meta.append(label, sound, actions);
      thumb.append(img, meta);
      thumb.addEventListener("click", () => {
        void pad.editMouthShape(index);
      });
      box.append(thumb);
    });
  }

  function loadRecentColors(): string[] {
    try {
      const raw = localStorage.getItem(RECENT_COLORS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item): item is string => typeof item === "string" && /^#[0-9a-fA-F]{6}$/.test(item)).slice(0, 8);
    } catch {
      return [];
    }
  }

  function saveRecentColors(colors: string[]): void {
    try {
      localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(colors.slice(0, 8)));
    } catch {
      /* ignore quota */
    }
  }

  function bindDraw(): void {
    const swatches = $("swatches");
    const recentBox = $("recentSwatches");
    let recentColors = loadRecentColors();
    let wheelHue = 0;
    let wheelSat = 0;
    let wheelVal = 1;
    const wheelCanvas = $("colorWheel") as HTMLCanvasElement;
    const preview = $("colorWheelPreview");

    const markActiveSwatch = (color: string) => {
      document.querySelectorAll("#swatches .swatch, #recentSwatches .swatch").forEach((el) => el.classList.remove("active"));
      const match = [...document.querySelectorAll<HTMLButtonElement>("#swatches .swatch, #recentSwatches .swatch")].find(
        (el) => el.dataset.color === color,
      );
      if (match) match.classList.add("active");
      else $("customColorBtn")?.classList.add("active");
    };

    const applyColor = (color: string, remember: boolean) => {
      pad.color = color;
      preview.style.background = color;
      if (remember && !COLORS.includes(color)) {
        recentColors = [color, ...recentColors.filter((item) => item !== color)].slice(0, 8);
        saveRecentColors(recentColors);
        renderRecentSwatches();
      }
      markActiveSwatch(color);
    };

    const renderRecentSwatches = () => {
      recentBox.innerHTML = "";
      recentColors.forEach((color) => {
        const swatch = document.createElement("button");
        swatch.type = "button";
        swatch.className = "swatch";
        swatch.dataset.color = color;
        swatch.style.background = color;
        swatch.title = "Recent color";
        swatch.addEventListener("click", () => applyColor(color, false));
        recentBox.append(swatch);
      });
    };

    const paintWheel = () => {
      paintColorWheel(wheelCanvas, wheelVal, wheelHue, wheelSat);
      preview.style.background = hsvToHex(wheelHue, wheelSat, wheelVal);
    };

    const openWheel = () => {
      const hsv = hexToHsv(pad.color);
      wheelHue = hsv.h;
      wheelSat = hsv.s;
      wheelVal = hsv.v < 0.2 ? 1 : hsv.v;
      input("colorBrightness").value = String(Math.round(wheelVal * 100));
      $("colorWheelOverlay").classList.remove("hidden");
      paintWheel();
    };

    const closeWheel = (commit: boolean) => {
      if (commit) applyColor(hsvToHex(wheelHue, wheelSat, wheelVal), true);
      $("colorWheelOverlay").classList.add("hidden");
    };

    const pickFromWheel = (event: PointerEvent) => {
      const picked = pickWheelColor(wheelCanvas, event.clientX, event.clientY, wheelVal);
      if (!picked) return;
      wheelHue = picked.h;
      wheelSat = picked.s;
      paintWheel();
      applyColor(hsvToHex(wheelHue, wheelSat, wheelVal), false);
    };

    COLORS.forEach((color, index) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = `swatch${index === 0 ? " active" : ""}`;
      swatch.dataset.color = color;
      swatch.style.background = color;
      swatch.addEventListener("click", () => applyColor(color, false));
      swatches.append(swatch);
    });
    const custom = document.createElement("button");
    custom.type = "button";
    custom.id = "customColorBtn";
    custom.className = "swatch swatch-custom";
    custom.dataset.testid = "custom-color-btn";
    custom.title = "Pick any color";
    custom.setAttribute("aria-label", "Pick any color");
    custom.addEventListener("click", () => openWheel());
    swatches.append(custom);
    renderRecentSwatches();

    let wheelPointer: number | null = null;
    wheelCanvas.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      wheelPointer = event.pointerId;
      try {
        wheelCanvas.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      pickFromWheel(event);
    });
    wheelCanvas.addEventListener("pointermove", (event) => {
      if (wheelPointer !== event.pointerId) return;
      event.preventDefault();
      pickFromWheel(event);
    });
    const endWheel = (event: PointerEvent) => {
      if (wheelPointer !== event.pointerId) return;
      wheelPointer = null;
      applyColor(hsvToHex(wheelHue, wheelSat, wheelVal), true);
    };
    wheelCanvas.addEventListener("pointerup", endWheel);
    wheelCanvas.addEventListener("pointercancel", endWheel);
    input("colorBrightness").addEventListener("input", () => {
      wheelVal = Number(input("colorBrightness").value) / 100;
      paintWheel();
      applyColor(hsvToHex(wheelHue, wheelSat, wheelVal), false);
    });
    $("colorWheelDone").addEventListener("click", () => closeWheel(true));
    $("colorWheelClose").addEventListener("click", () => closeWheel(true));
    $("colorWheelOverlay").addEventListener("pointerdown", (event) => {
      if (event.target === $("colorWheelOverlay")) closeWheel(true);
    });

    pad.onChange = () => {
      syncStudioChrome();
      renderMouthThumbs();
    };
    pad.onViewChange = () => {
      $("drawZoomLabel").textContent = `${pad.zoomPercent}%`;
    };
    $("toolPen").addEventListener("click", () => {
      pad.setTool("pen");
      applyActiveToolSize();
      syncToolSizeButtons();
    });
    $("toolEraser").addEventListener("click", () => {
      pad.setTool("eraser");
      applyActiveToolSize();
      syncToolSizeButtons();
    });
    $("toolFill").addEventListener("click", () => {
      pad.setTool("fill");
    });
    $("toolMouth").addEventListener("click", () => {
      pad.setTool("lasso");
    });
    $("toolMouthJump").addEventListener("click", () => {
      pad.setTool("lasso");
    });
    $("toolHand").addEventListener("click", () => {
      pad.setHandMode(!pad.handMode);
    });
    $("drawZoomIn").addEventListener("click", () => pad.zoomBy(1.25));
    $("drawZoomOut").addEventListener("click", () => pad.zoomBy(1 / 1.25));
    $("drawZoomFit").addEventListener("click", () => pad.fitView());
    input("drawOpacity").addEventListener("input", () => {
      pad.setOpacity(Number(input("drawOpacity").value) / 100);
    });
    input("pressureToggle").addEventListener("change", () => {
      pad.setPressureEnabled(input("pressureToggle").checked);
    });
    $("penSizes").querySelectorAll("button").forEach((item) => {
      item.addEventListener("click", () => {
        penSize = Number((item as HTMLButtonElement).dataset.size);
        pad.setTool("pen");
        applyActiveToolSize();
        syncToolSizeButtons();
      });
    });
    $("eraserSizes").querySelectorAll("button").forEach((item) => {
      item.addEventListener("click", () => {
        eraserSize = Number((item as HTMLButtonElement).dataset.size);
        pad.setTool("eraser");
        applyActiveToolSize();
        syncToolSizeButtons();
      });
    });
    $("drawUndo").addEventListener("click", () => pad.undo());
    $("drawRedo").addEventListener("click", () => pad.redo());
    $("newImage").addEventListener("click", () => {
      if (!window.confirm("Start a new image? This erases the current drawing.")) return;
      pad.clear();
      editingAssetId = null;
      savedArtRevision = null;
      input("saveName").value = "";
      refreshLibrarySaveLight();
    });
    $("copyStudioImage").addEventListener("click", () => {
      editingAssetId = null;
      savedArtRevision = null;
      input("saveName").value = "Untitled";
      refreshLibrarySaveLight();
      toast("Copied. The original drawing is unchanged.");
    });
    const pasteStudioSrc = async (src: string) => {
      await pad.addPasteLayer(src);
      toast("Pasted image. Drag to move it, or drag the corner to resize.");
    };
    $("pasteStudioImage").addEventListener("click", () => {
      void (async () => {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const type = item.types.find((entry) => entry.startsWith("image/"));
            if (!type) continue;
            const blob = await item.getType(type);
            await pasteStudioSrc(await readFileAsDataUrl(new File([blob], "paste.png", { type })));
            return;
          }
        } catch {
          /* Tablet browsers often block clipboard reads, so the picker is the fallback. */
        }
        input("pasteStudioFile").click();
      })();
    });
    input("pasteStudioFile").addEventListener("change", () => {
      const file = input("pasteStudioFile").files?.[0];
      input("pasteStudioFile").value = "";
      if (!file) return;
      void readFileAsDataUrl(file).then((src) => pasteStudioSrc(src));
    });
    $("removeStudioBackground").addEventListener("click", () => {
      const layer = pad.selectedLayer();
      if (!layer) {
        toast("Paste or select an image first");
        return;
      }
      toast("Removing background…");
      void removeImageBackground(layer.src).then(async (result) => {
        await pad.replaceSelectedLayerSrc(result.src);
        toast(result.method === "mediapipe" ? "Background removed" : "Background removed with the built-in color key");
      }).catch(() => toast("Could not remove that background"));
    });
    input("onionToggle").addEventListener("change", () => {
      pad.setOnion(pad.lastSavedSrc, input("onionToggle").checked);
    });
    $("saveMouthShape").addEventListener("click", () => {
      pad.saveMouthShape();
    });
    const bindMouthSlider = (id: string, key: "offsetX" | "offsetY" | "scale" | "rotation") => {
      const slider = input(id);
      slider.addEventListener("pointerdown", () => pad.snapshot());
      slider.addEventListener("input", () => {
        void pad.setMouthTransform({ [key]: Number(slider.value) }, false);
      });
    };
    bindMouthSlider("mouthOffsetX", "offsetX");
    bindMouthSlider("mouthOffsetY", "offsetY");
    bindMouthSlider("mouthScale", "scale");
    bindMouthSlider("mouthRotation", "rotation");
    $("mouthResetTransform").addEventListener("click", () => {
      void pad.resetMouthTransform();
    });
    $("mouthApplyAll").addEventListener("click", () => {
      pad.applyMouthTransformToAll();
      toast("Applied this mouth position to every mouth");
    });
    $("addMouthShape").addEventListener("click", () => {
      pad.clearMouthZone();
      pad.setTool("pen");
      pad.handMode = false;
      applyActiveToolSize();
      syncStudioChrome();
    });
    input("importMouthShapes").addEventListener("change", () => {
      const files = Array.from(input("importMouthShapes").files ?? []);
      input("importMouthShapes").value = "";
      if (!files.length) return;
      void pad.importMouthShapes(files).then((count) => {
        if (!count) toast("Could not import those mouth images");
        else toast(count === 1 ? "Imported 1 mouth shape" : `Imported ${count} mouth shapes`);
      });
    });
    const saveAsset = async (overwrite: boolean) => {
      const kind = select("saveKind").value === "prop" ? "prop" : "pose";
      const folder = select("saveFolder").value || defaultLibraryFolder(kind) || CHARACTERS_FOLDER;
      const name = input("saveName").value.trim() || (kind === "pose" ? "Custom Pose" : "Custom Prop");
      const src = pad.toDataUrl();
      const wiggleOn = input("drawWiggle").checked;
      const wiggleStrength = clampWiggleStrength(Number(input("drawWiggleStrength").value) || DEFAULT_WIGGLE_STRENGTH);
      const mouthRig: MouthRig | undefined =
        pad.mouthShapes.length > 0 && pad.mouthRegion
          ? {
              region: { ...pad.mouthRegion },
              bodySrc: pad.bodyWithoutMouth(),
              shapes: pad.mouthShapes.map((shape) => ({ ...shape })),
            }
          : undefined;
      if (mouthRig && wiggleOn) {
        mouthRig.bodyFrames = await makeWiggleFrames(mouthRig.bodySrc, wiggleStrength);
      }
      const frames = wiggleOn ? await makeWiggleFrames(src, wiggleStrength) : undefined;
      pushHistory();
      if (overwrite && editingAssetId) {
        const asset = project.assets.find((item) => item.id === editingAssetId);
        if (asset) {
          asset.name = name;
          asset.src = src;
          asset.kind = kind;
          asset.category = folder;
          asset.mouthRig = mouthRig;
          asset.frames = frames;
          asset.wiggleStrength = wiggleOn ? wiggleStrength : undefined;
        }
      } else {
        const asset: Asset = {
          id: uid("asset"),
          name,
          kind,
          category: folder,
          src,
          frames,
          wiggleStrength: wiggleOn ? wiggleStrength : undefined,
          mouthRig,
        };
        project.assets.push(asset);
        selectedAssetId = asset.id;
        editingAssetId = asset.id;
      }
      pad.lastSavedSrc = src;
      pad.setOnion(src, input("onionToggle").checked);
      markLibraryDrawingSaved();
      markDirty();
      preloadProject(project, () => renderAll());
      renderLibrary();
    };
    $("poseDone").addEventListener("click", () => $("saveRunPose").click());
    $("poseCancel").addEventListener("click", () => closeRunPoseStudio());
    $("saveRunPose").addEventListener("click", () => {
      if (!runPoseEdit) return;
      const hit = findClip(project, runPoseEdit.clipId);
      if (!hit) return;
      const src = pad.toDataUrl();
      pushHistory();
      const run = ensureRun(hit.clip);
      if (runPoseEdit.poseIndex >= 0 && run.poses[runPoseEdit.poseIndex]) {
        run.poses[runPoseEdit.poseIndex] = { ...run.poses[runPoseEdit.poseIndex]!, src };
      } else if (run.poses.length < RUN_POSE_MAX) {
        run.poses.push({ id: uid("run"), src });
      }
      run.enabled = true;
      markDirty();
      preloadProject(project, () => renderStage());
      closeRunPoseStudio();
    });
    $("saveDrawing").addEventListener("click", () => {
      const existing = editingAssetId ? project.assets.find((item) => item.id === editingAssetId) : undefined;
      const name = input("saveName").value.trim();
      if (existing && name && name !== existing.name) {
        void saveAsset(false);
        return;
      }
      if (existing) {
        $("overwriteCharacterModal").classList.remove("hidden");
        return;
      }
      void saveAsset(false);
    });
    $("overwriteCharacterYes").addEventListener("click", () => {
      $("overwriteCharacterModal").classList.add("hidden");
      void saveAsset(true);
    });
    $("overwriteCharacterNo").addEventListener("click", () => {
      $("overwriteCharacterModal").classList.add("hidden");
    });
    select("saveKind").addEventListener("change", () => syncSaveFolderChoices());
    $("addLibraryFolder").addEventListener("click", () => openLibraryFolderModal(null));
    $("libraryFolderCancel").addEventListener("click", () => $("libraryFolderModal").classList.add("hidden"));
    $("libraryFolderSave").addEventListener("click", () => {
      const name = input("libraryFolderName").value.trim();
      if (!name) return;
      if (isBuiltInLibraryFolder(name)) {
        toast("That folder name is already used");
        return;
      }
      const folders = project.libraryFolders ?? [];
      if (libraryFolderEdit) {
        if (name !== libraryFolderEdit && folders.includes(name)) {
          toast("That folder name is already used");
          return;
        }
        project.libraryFolders = folders.map((folder) => (folder === libraryFolderEdit ? name : folder));
        for (const asset of project.assets) {
          if (asset.category === libraryFolderEdit) asset.category = name;
        }
        if (openLibraryFolders.has(libraryFolderEdit)) {
          openLibraryFolders.delete(libraryFolderEdit);
          openLibraryFolders.add(name);
        }
      } else if (!folders.includes(name)) {
        project.libraryFolders = [...folders, name];
      }
      $("libraryFolderModal").classList.add("hidden");
      markDirty();
      renderLibrary();
    });
    $("moveLibraryItemCancel").addEventListener("click", () => $("moveLibraryItemModal").classList.add("hidden"));
    $("moveLibraryItemSave").addEventListener("click", () => {
      const asset = project.assets.find((item) => item.id === movingLibraryAssetId);
      if (asset) {
        asset.category = select("moveLibraryFolder").value;
        markDirty();
        renderLibrary();
      }
      $("moveLibraryItemModal").classList.add("hidden");
    });
    $("deleteLibraryFolderNo").addEventListener("click", () => $("deleteLibraryFolderModal").classList.add("hidden"));
    $("deleteLibraryFolderYes").addEventListener("click", () => {
      const folderName = deletingLibraryFolder;
      if (folderName && !isBuiltInLibraryFolder(folderName)) {
        project.libraryFolders = (project.libraryFolders ?? []).filter((folder) => folder !== folderName);
        for (const asset of project.assets) {
          if (asset.category === folderName) asset.category = defaultLibraryFolder(asset.kind) ?? CHARACTERS_FOLDER;
        }
        openLibraryFolders.delete(folderName);
        markDirty();
        renderLibrary();
      }
      deletingLibraryFolder = null;
      $("deleteLibraryFolderModal").classList.add("hidden");
    });
    $("loadFromLibrary").addEventListener("click", () => {
      $("studioLibrary").scrollIntoView({ behavior: "smooth" });
    });
    $("openStudio").addEventListener("click", () => openStudio());
    window.addEventListener("paste", (event) => {
      if ($("drawStudio").classList.contains("hidden") || runPoseEdit) return;
      const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      void readFileAsDataUrl(file).then((src) => pasteStudioSrc(src));
    });
    $("closeStudio").addEventListener("click", () => {
      if (runPoseEdit) {
        closeRunPoseStudio();
        return;
      }
      if (studioHasUnsavedChanges()) {
        $("unsavedStudioModal").classList.remove("hidden");
        return;
      }
      $("drawStudio").classList.add("hidden");
    });
    $("unsavedStudioCancel").addEventListener("click", () => $("unsavedStudioModal").classList.add("hidden"));
    $("unsavedStudioDiscard").addEventListener("click", () => {
      $("unsavedStudioModal").classList.add("hidden");
      $("drawStudio").classList.add("hidden");
    });
    $("unsavedStudioSave").addEventListener("click", () => {
      $("unsavedStudioModal").classList.add("hidden");
      const name = input("saveName").value.trim();
      const match = name ? project.assets.find((item) => item.name === name) : undefined;
      if (match) {
        $("studioNameConflictModal").classList.remove("hidden");
        return;
      }
      void saveAsset(false).then(() => $("drawStudio").classList.add("hidden"));
    });
    $("studioNameConflictRename").addEventListener("click", () => {
      $("studioNameConflictModal").classList.add("hidden");
      input("saveName").focus();
      input("saveName").select();
    });
    $("studioNameConflictOverwrite").addEventListener("click", () => {
      $("studioNameConflictModal").classList.add("hidden");
      const name = input("saveName").value.trim();
      const match = project.assets.find((item) => item.name === name);
      if (match) editingAssetId = match.id;
      void saveAsset(true).then(() => $("drawStudio").classList.add("hidden"));
    });
    $("editAsset").addEventListener("click", () => {
      const asset = project.assets.find((item) => item.id === selectedAssetId);
      if (asset) openStudio(asset);
    });
    const applyLibraryWiggle = async () => {
      const on = input("libraryWiggle").checked;
      const strength = clampWiggleStrength(Number(input("libraryWiggleStrength").value) || DEFAULT_WIGGLE_STRENGTH);
      pushHistory();
      for (const asset of project.assets) {
        if (asset.kind !== "pose") continue;
        asset.frames = on ? await makeWiggleFrames(asset.src, strength) : undefined;
        asset.wiggleStrength = on ? strength : undefined;
        if (asset.mouthRig) {
          asset.mouthRig = {
            ...asset.mouthRig,
            bodyFrames: on ? await makeWiggleFrames(asset.mouthRig.bodySrc, strength) : undefined,
          };
        }
      }
      markDirty();
      preloadProject(project, () => renderStage());
      renderStage();
    };
    input("libraryWiggle").addEventListener("change", () => void applyLibraryWiggle());
    input("libraryWiggleStrength").addEventListener("change", () => {
      if (input("libraryWiggle").checked) void applyLibraryWiggle();
    });
  }

  function bindSoundtrack(): void {
    $("btnRecord").addEventListener("click", async () => {
      try {
        await audioCtx.resume();
        const stream = await mic.start(audioCtx, (level) => {
          ($("micMeter") as HTMLElement).style.width = `${Math.round(level * 100)}%`;
          $("micStatus").textContent = "Recording…";
        });
        recordedChunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (event) => {
          if (event.data.size) recordedChunks.push(event.data);
        };
        recorder.start();
        button("btnStopRecord").disabled = false;
      } catch {
        $("micStatus").textContent = "Mic permission needed";
      }
    });
    $("btnStopRecord").addEventListener("click", async () => {
      if (!recorder) return;
      const done = new Promise<Blob>((resolve) => {
        recorder!.onstop = () => resolve(new Blob(recordedChunks, { type: recorder?.mimeType || "audio/webm" }));
      });
      recorder.stop();
      mic.stop();
      const blob = await done;
      const src = await readFileAsDataUrl(new File([blob], "voice.webm", { type: blob.type }));
      const buffer = await decodeAudio(audioCtx, src);
      setAudioBuffer(src, buffer);
      pendingRecording = {
        id: uid("snd"),
        name: input("soundtrackName").value.trim() || `Voice ${project.soundtrack.length + 1}`,
        src,
        duration: buffer.duration,
        kind: "voice",
      };
      $("micStatus").textContent = "Mic idle";
      ($("micMeter") as HTMLElement).style.width = "0";
      button("btnStopRecord").disabled = true;
      renderSoundtrack();
    });
    input("soundtrackUpload").addEventListener("change", async () => {
      const file = input("soundtrackUpload").files?.[0];
      if (!file) return;
      const src = await readFileAsDataUrl(file);
      const buffer = await decodeAudio(audioCtx, src);
      setAudioBuffer(src, buffer);
      pushHistory();
      project.soundtrack.push({
        id: uid("snd"),
        name: file.name,
        src,
        duration: buffer.duration,
        kind: "music",
      });
      markDirty();
      renderSoundtrack();
    });
    input("sfxUpload").addEventListener("change", async () => {
      const file = input("sfxUpload").files?.[0];
      input("sfxUpload").value = "";
      if (!file) return;
      try {
        const src = await readFileAsDataUrl(file);
        const buffer = await decodeAudio(audioCtx, src);
        setAudioBuffer(src, buffer);
        pendingSfxUpload = {
          src,
          duration: buffer.duration,
          fileName: file.name.replace(/\.[a-z0-9]+$/i, "") || "My sound",
        };
        input("sfxUploadName").value = pendingSfxUpload.fileName;
        fillCategorySelect(select("sfxUploadCategory"), MY_SOUNDS, true);
        $("sfxNewCategoryWrap").classList.add("hidden");
        input("sfxNewCategory").value = "";
        $("sfxUploadModal").classList.remove("hidden");
      } catch {
        toast("Could not open that sound");
      }
    });
    select("sfxUploadCategory").addEventListener("change", () => {
      $("sfxNewCategoryWrap").classList.toggle("hidden", select("sfxUploadCategory").value !== "__new__");
    });
    $("sfxUploadCancel").addEventListener("click", () => {
      pendingSfxUpload = null;
      $("sfxUploadModal").classList.add("hidden");
    });
    $("sfxUploadSave").addEventListener("click", () => {
      if (!pendingSfxUpload) return;
      const name = input("sfxUploadName").value.trim() || pendingSfxUpload.fileName;
      let category = select("sfxUploadCategory").value;
      if (category === "__new__") {
        category = input("sfxNewCategory").value.trim();
        if (!category) {
          toast("Type a name for the new category");
          return;
        }
      }
      if (!category) category = MY_SOUNDS;
      if (category !== MY_SOUNDS && !SOUND_CATEGORIES.some((item) => item.name === category) && !deviceCategories.includes(category)) {
        deviceCategories.push(category);
      }
      const item: CustomSfx = {
        id: uid("sfx"),
        name,
        src: pendingSfxUpload.src,
        duration: pendingSfxUpload.duration,
        category,
      };
      deviceSounds.push(item);
      project.customSfx.push({ ...item });
      project.customCategories = [...deviceCategories];
      pendingSfxUpload = null;
      $("sfxUploadModal").classList.add("hidden");
      openSoundFolders.add(category);
      void persistSoundLibrary();
      markDirty();
      renderSfx();
    });
    $("sfxEditCancel").addEventListener("click", () => {
      editingCustomSfxId = null;
      $("sfxEditModal").classList.add("hidden");
    });
    $("sfxEditSave").addEventListener("click", () => {
      const sound = deviceSounds.find((item) => item.id === editingCustomSfxId);
      if (!sound) return;
      sound.name = input("sfxEditName").value.trim() || sound.name;
      sound.category = select("sfxEditCategory").value || MY_SOUNDS;
      const projectSound = project.customSfx.find((item) => item.id === sound.id);
      if (projectSound) {
        projectSound.name = sound.name;
        projectSound.category = sound.category;
      }
      editingCustomSfxId = null;
      $("sfxEditModal").classList.add("hidden");
      openSoundFolders.add(sound.category);
      void persistSoundLibrary();
      markDirty();
      renderSfx();
    });
    $("sfxEditDelete").addEventListener("click", () => {
      const sound = deviceSounds.find((item) => item.id === editingCustomSfxId);
      if (!sound) return;
      if (!window.confirm(`Delete “${sound.name}”?`)) return;
      deviceSounds = deviceSounds.filter((item) => item.id !== sound.id);
      project.customSfx = project.customSfx.filter((item) => item.id !== sound.id);
      editingCustomSfxId = null;
      $("sfxEditModal").classList.add("hidden");
      void persistSoundLibrary();
      markDirty();
      renderSfx();
    });
    $("searchFreeStickers").addEventListener("click", () => {
      renderStickerSourceChips();
      $("stickerSearchModal").classList.remove("hidden");
      input("stickerSearchInput").focus();
    });
    $("stickerSearchClose").addEventListener("click", () => $("stickerSearchModal").classList.add("hidden"));
    $("stickerSearchGo").addEventListener("click", () => {
      void runStickerSearch();
    });
    $("stickerSearchMore").addEventListener("click", () => {
      stickerSearchShown += STICKER_PAGE_SIZE;
      renderStickerSearchResults();
    });
    input("stickerSearchInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void runStickerSearch();
      }
    });
    input("stickerSearchInput").addEventListener("change", () => {
      void runStickerSearch();
    });
    $("copyStickerCredits").addEventListener("click", () => {
      const line = youtubeCreditLine(usedStickerSources(project.assets));
      if (!line) {
        toast("Place an imported sticker on the stage first");
        return;
      }
      void navigator.clipboard.writeText(line).then(
        () => toast("Credit line copied"),
        () => toast("Could not copy the credit line"),
      );
    });
    input("stickerUpload").addEventListener("change", async () => {
      const file = input("stickerUpload").files?.[0];
      input("stickerUpload").value = "";
      if (!file) return;
      const okType = /image\/(png|webp|gif|svg\+xml)/i.test(file.type) || /\.(png|webp|gif|svg)$/i.test(file.name);
      if (!okType) {
        toast("Please choose a PNG, WebP, GIF, or SVG sticker");
        return;
      }
      const src = await readFileAsDataUrl(file);
      pendingStickerUpload = { src, fileName: file.name.replace(/\.[a-z0-9]+$/i, "") || "My sticker" };
      input("stickerUploadName").value = pendingStickerUpload.fileName;
      fillStickerCategorySelect(select("stickerUploadCategory"), MY_STICKERS, true);
      $("stickerNewCategoryWrap").classList.add("hidden");
      input("stickerNewCategory").value = "";
      $("stickerUploadModal").classList.remove("hidden");
    });
    select("stickerUploadCategory").addEventListener("change", () => {
      $("stickerNewCategoryWrap").classList.toggle("hidden", select("stickerUploadCategory").value !== "__new__");
    });
    $("stickerUploadCancel").addEventListener("click", () => {
      pendingStickerUpload = null;
      $("stickerUploadModal").classList.add("hidden");
    });
    $("stickerUploadSave").addEventListener("click", () => {
      if (!pendingStickerUpload) return;
      const name = input("stickerUploadName").value.trim() || pendingStickerUpload.fileName;
      let category = select("stickerUploadCategory").value;
      if (category === "__new__") {
        category = input("stickerNewCategory").value.trim();
        if (!category) {
          toast("Type a name for the new category");
          return;
        }
      }
      if (!category) category = MY_STICKERS;
      if (category !== MY_STICKERS && !STICKER_CATEGORIES.some((item) => item.name === category) && !deviceStickerCategories.includes(category)) {
        deviceStickerCategories.push(category);
      }
      const sticker: LibrarySticker = { id: uid("sticker"), name, src: pendingStickerUpload.src, category };
      deviceStickers.push(sticker);
      project.stickerCategories = [...deviceStickerCategories];
      pendingStickerUpload = null;
      $("stickerUploadModal").classList.add("hidden");
      openStickerFolders.add(category);
      void persistStickerLibrary();
      markDirty();
      renderStickers();
    });
    $("stickerEditCancel").addEventListener("click", () => {
      editingStickerId = null;
      $("stickerEditModal").classList.add("hidden");
    });
    $("stickerEditSave").addEventListener("click", () => {
      const sticker = deviceStickers.find((item) => item.id === editingStickerId);
      if (!sticker) return;
      sticker.name = input("stickerEditName").value.trim() || sticker.name;
      sticker.category = select("stickerEditCategory").value || MY_STICKERS;
      const asset = project.assets.find((item) => item.id === sticker.id);
      if (asset) {
        asset.name = sticker.name;
        asset.category = sticker.category;
      }
      for (const track of project.tracks) {
        for (const clip of track.clips) {
          if (clip.assetId === sticker.id) clip.name = sticker.name;
        }
      }
      editingStickerId = null;
      $("stickerEditModal").classList.add("hidden");
      openStickerFolders.add(sticker.category);
      void persistStickerLibrary();
      markDirty();
      renderAll();
    });
    $("stickerEditDelete").addEventListener("click", () => {
      const sticker = deviceStickers.find((item) => item.id === editingStickerId);
      if (!sticker) return;
      if (!window.confirm(`Delete “${sticker.name}”?`)) return;
      deviceStickers = deviceStickers.filter((item) => item.id !== sticker.id);
      project.assets = project.assets.filter((asset) => asset.id !== sticker.id);
      for (const track of project.tracks) {
        track.clips = track.clips.filter((clip) => clip.assetId !== sticker.id);
      }
      if (selectedClipId && !findClip(project, selectedClipId)) selectedClipId = null;
      editingStickerId = null;
      $("stickerEditModal").classList.add("hidden");
      void persistStickerLibrary();
      markDirty();
      renderAll();
    });
    input("photoUpload").addEventListener("change", async () => {
      const file = input("photoUpload").files?.[0];
      if (!file) return;
      const src = await readFileAsDataUrl(file);
      pushHistory();
      const asset: Asset = { id: uid("photo"), name: file.name, kind: "photo", src };
      project.assets.push(asset);
      selectedAssetId = asset.id;
      markDirty();
      renderLibrary();
    });
    input("talkSensitivity").addEventListener("input", () => {
      project.talkSensitivity = Number(input("talkSensitivity").value);
      markDirty();
      renderStage();
    });
  }

  function shortcutRows(): { key: keyof ShortcutMap; label: string }[] {
    return [
      { key: "playPause", label: "Play / Pause" },
      { key: "undo", label: "Undo" },
      { key: "redo", label: "Redo" },
      { key: "rotateModifier", label: "Camera / Item Rotate modifier" },
      { key: "prevKeyframe", label: "Prev Keyframe" },
      { key: "nextKeyframe", label: "Next Keyframe" },
      { key: "timelineScrollModifier", label: "Timeline Horizontal Scroll modifier" },
      { key: "deleteClip", label: "Delete Clip" },
      { key: "eraseKeyframe", label: "Erase Keyframe" },
    ];
  }

  function renderShortcuts(): void {
    const list = $("shortcutList");
    list.innerHTML = "";
    for (const row of shortcutRows()) {
      const wrap = document.createElement("div");
      wrap.className = "shortcut-row";
      wrap.innerHTML = `<span>${row.label}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.testid = `shortcut-${row.key}`;
      const value = shortcuts[row.key];
      btn.textContent = capturingShortcut === row.key ? "Press a key…" : formatShortcut(String(value));
      btn.addEventListener("click", () => {
        if (row.key === "rotateModifier" || row.key === "timelineScrollModifier") {
          const order: RotateModifier[] = ["Shift", "Control", "Alt"];
          const current = shortcuts[row.key];
          shortcuts[row.key] = order[(order.indexOf(current) + 1) % order.length]!;
          saveShortcuts(shortcuts);
          renderShortcuts();
          return;
        }
        capturingShortcut = row.key;
        renderShortcuts();
      });
      wrap.append(btn);
      list.append(wrap);
    }
  }

  function openSettings(): void {
    $("fileMenu").classList.add("hidden");
    document.querySelectorAll<HTMLInputElement>('input[name="themeChoice"]').forEach((el) => {
      el.checked = el.value === theme;
    });
    $("settingsModal").classList.remove("hidden");
    renderStickerCredits();
    renderShortcuts();
    requestAnimationFrame(() => syncAllScrollSliders());
  }

  function applySplit(height: number): void {
    const next = clamp(height, 120, Math.max(160, window.innerHeight - 220));
    document.documentElement.style.setProperty("--timeline-h", `${next}px`);
    saveSplitHeight(next);
    requestAnimationFrame(() => renderStage());
  }

  function bindSplit(): void {
    const stored = loadSplitHeight();
    if (stored) applySplit(stored);
    else if (window.innerWidth >= 1100 && window.innerHeight <= 820) applySplit(210);
    const bar = $("splitBar");
    const handle = $("splitHandle");
    const startDrag = (event: PointerEvent) => {
      event.preventDefault();
      bar.setPointerCapture(event.pointerId);
      handle.setPointerCapture(event.pointerId);
      const startY = event.clientY;
      const startH = $("app").querySelector(".timeline-panel")!.getBoundingClientRect().height;
      const move = (ev: PointerEvent) => {
        applySplit(startH - (ev.clientY - startY));
      };
      const up = () => {
        bar.removeEventListener("pointermove", move);
        handle.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      bar.addEventListener("pointermove", move);
      handle.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    };
    bar.addEventListener("pointerdown", startDrag);
    handle.addEventListener("pointerdown", startDrag);
  }

  async function renderHome(): Promise<void> {
    folders = await listFolders();
    const summaries = await listProjectSummaries();
    const tabs = $("folderTabs");
    tabs.innerHTML = "";
    const all = document.createElement("button");
    all.type = "button";
    all.className = `folder-tab${activeFolderId === "all" ? " active" : ""}`;
    all.textContent = "All Projects";
    all.dataset.testid = "folder-all";
    all.addEventListener("click", () => {
      activeFolderId = "all";
      void renderHome();
    });
    tabs.append(all);
    for (const folder of folders) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = `folder-tab${activeFolderId === folder.id ? " active" : ""}`;
      tab.textContent = folder.name;
      tab.dataset.testid = `folder-${folder.name}`;
      tab.addEventListener("click", () => {
        activeFolderId = folder.id;
        void renderHome();
      });
      tab.addEventListener("dblclick", () => {
        const name = window.prompt("Rename folder", folder.name);
        if (!name) return;
        folder.name = name.trim() || folder.name;
        void saveFolder(folder).then(() => renderHome());
      });
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "×";
      del.title = "Delete folder";
      del.addEventListener("click", (event) => {
        event.stopPropagation();
        if (!window.confirm(`Delete folder “${folder.name}”? Projects stay in All Projects.`)) return;
        void deleteFolder(folder.id).then(() => {
          if (activeFolderId === folder.id) activeFolderId = "all";
          void renderHome();
        });
      });
      tab.append(del);
      tabs.append(tab);
    }
    const grid = $("projectGrid");
    grid.innerHTML = "";
    const visible = summaries.filter((item) => activeFolderId === "all" || item.folderId === activeFolderId);
    if (visible.length === 0) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "No saved animations in this folder yet.";
      grid.append(empty);
      requestAnimationFrame(() => syncAllScrollSliders());
      void cloudUi?.renderHome();
      return;
    }
    for (const summary of visible) {
      const card = document.createElement("article");
      card.className = "project-card";
      card.dataset.testid = `project-card-${summary.title}`;
      const thumb = document.createElement("canvas");
      thumb.className = "project-thumb";
      thumb.width = 320;
      thumb.height = 180;
      card.append(thumb);
      const title = document.createElement("h3");
      title.textContent = summary.title;
      card.append(title);
      const meta = document.createElement("p");
      meta.className = "hint";
      meta.textContent = `${summary.aspect === "portrait" ? "9:16 Shorts" : "16:9 Landscape"} · ${new Date(summary.updatedAt).toLocaleString()}`;
      card.append(meta);
      const row = document.createElement("div");
      row.className = "row";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "primary";
      open.textContent = "Open";
      open.addEventListener("click", () => void openSaved(summary.id));
      const rename = document.createElement("button");
      rename.type = "button";
      rename.textContent = "Rename";
      rename.addEventListener("click", async () => {
        const loaded = await loadProjectById(summary.id);
        if (!loaded) return;
        const name = window.prompt("Rename project", loaded.title);
        if (!name) return;
        loaded.title = name.trim() || loaded.title;
        await saveProject(loaded);
        await cloudUi?.renameIfNeeded(loaded);
        void renderHome();
      });
      const dup = document.createElement("button");
      dup.type = "button";
      dup.textContent = "Duplicate";
      dup.addEventListener("click", async () => {
        const loaded = await loadProjectById(summary.id);
        if (!loaded) return;
        await saveProject(duplicateProject(loaded));
        void renderHome();
      });
      const move = document.createElement("button");
      move.type = "button";
      move.textContent = "Move";
      move.addEventListener("click", async () => {
        const loaded = await loadProjectById(summary.id);
        if (!loaded) return;
        const names = ["All Projects", ...folders.map((folder) => folder.name)];
        const choice = window.prompt(`Move to folder:\n${names.join(", ")}`, "All Projects");
        if (choice == null) return;
        const folder = folders.find((item) => item.name === choice.trim());
        loaded.folderId = folder?.id ?? null;
        await saveProject(loaded);
        void renderHome();
      });
      const del = document.createElement("button");
      del.type = "button";
      del.className = "danger";
      del.textContent = "Delete";
      del.addEventListener("click", async () => {
        if (!window.confirm(`Delete “${summary.title}”?`)) return;
        await deleteProject(summary.id);
        void renderHome();
      });
      row.append(open, rename, dup, move, del);
      cloudUi?.decorateLocalCard(row, summary.id);
      card.append(row);
      card.addEventListener("click", (event) => {
        if (event.target instanceof HTMLButtonElement) return;
        void openSaved(summary.id);
      });
      grid.append(card);
      void loadProjectById(summary.id).then((loaded) => {
        if (!loaded) return;
        const paintThumb = () => {
          const off = document.createElement("canvas");
          renderProject(off, loaded, 0);
          thumb.width = 320;
          thumb.height = loaded.aspect === "portrait" ? 420 : 180;
          const ctx = thumb.getContext("2d");
          if (!ctx) return;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, thumb.width, thumb.height);
          const scale = Math.min(thumb.width / off.width, thumb.height / off.height);
          const w = off.width * scale;
          const h = off.height * scale;
          ctx.drawImage(off, (thumb.width - w) / 2, (thumb.height - h) / 2, w, h);
        };
        preloadProject(loaded, paintThumb);
        paintThumb();
      });
    }
    requestAnimationFrame(() => syncAllScrollSliders());
    void cloudUi?.renderHome();
  }

  async function openSaved(id: string): Promise<void> {
    const loaded = await loadProjectById(id);
    if (!loaded) return;
    setProject(loaded, true);
  }

  function undo(): void {
    const previous = history.undo(project);
    if (!previous) return;
    project = previous;
    selectedClipId = null;
    markDirty();
    renderAll();
  }

  function redo(): void {
    const next = history.redo(project);
    if (!next) return;
    project = next;
    selectedClipId = null;
    markDirty();
    renderAll();
  }

  function bindItemMenu(): void {
    document.addEventListener(
      "pointerdown",
      (event) => {
        if ($("itemContextMenu").classList.contains("hidden")) return;
        const target = event.target;
        if (target instanceof Node && $("itemContextMenu").contains(target)) return;
        closeItemMenu();
      },
      true,
    );
    $("replaceSoundCancel").addEventListener("click", () => {
      replaceClipId = null;
      $("replaceSoundModal").classList.add("hidden");
    });
    $("replaceSoundUpload").addEventListener("click", () => {
      $("replaceSoundModal").classList.add("hidden");
      input("replaceAudioInput").click();
    });
    input("replaceImageInput").addEventListener("change", async () => {
      const file = input("replaceImageInput").files?.[0];
      input("replaceImageInput").value = "";
      const clipId = replaceClipId;
      replaceClipId = null;
      if (!file || !clipId) return;
      const hit = clipById(clipId);
      if (!hit || hit.track.locked) {
        toast("This track is locked");
        return;
      }
      const asset = hit.clip.assetId ? project.assets.find((item) => item.id === hit.clip.assetId) : null;
      const kind = asset?.kind === "sticker" ? "sticker" : "photo";
      const ok =
        kind === "sticker"
          ? /image\/(png|webp|gif|svg\+xml)/i.test(file.type) || /\.(png|webp|gif|svg)$/i.test(file.name)
          : file.type.startsWith("image/");
      if (!ok) {
        toast(kind === "sticker" ? "Please choose a PNG, WebP, GIF, or SVG sticker" : "Please choose a picture");
        return;
      }
      const src = await readFileAsDataUrl(file);
      pushHistory();
      replaceClipImage(project, hit.clip, src, file.name.replace(/\.[a-z0-9]+$/i, "") || hit.clip.name, kind);
      markDirty();
      preloadProject(project, () => renderAll());
      renderAll();
    });
    input("replaceAudioInput").addEventListener("change", async () => {
      const file = input("replaceAudioInput").files?.[0];
      input("replaceAudioInput").value = "";
      const clipId = replaceClipId;
      replaceClipId = null;
      if (!file || !clipId) return;
      const hit = clipById(clipId);
      if (!hit || hit.track.locked) {
        toast("This track is locked");
        return;
      }
      try {
        const src = await readFileAsDataUrl(file);
        const buffer = await decodeAudio(audioCtx, src);
        setAudioBuffer(src, buffer);
        if (hit.track.kind === "sfx") {
          const custom: CustomSfx = {
            id: uid("sfx"),
            name: file.name.replace(/\.[a-z0-9]+$/i, "") || "My sound",
            src,
            duration: buffer.duration,
            category: MY_SOUNDS,
          };
          deviceSounds.push(custom);
          project.customSfx.push({ ...custom });
          void persistSoundLibrary();
          await applyAudioReplace(clipId, {
            name: custom.name,
            src,
            duration: buffer.duration,
            sfxId: "custom",
            customSfxId: custom.id,
          });
          return;
        }
        const item: SoundtrackItem = {
          id: uid("snd"),
          name: file.name.replace(/\.[a-z0-9]+$/i, "") || "Recording",
          src,
          duration: buffer.duration,
          kind: "music",
        };
        project.soundtrack.push(item);
        await applyAudioReplace(clipId, {
          name: item.name,
          src,
          duration: buffer.duration,
          soundtrackId: item.id,
        });
      } catch {
        toast("Could not read that sound");
      }
    });
  }

  function switchEditorTab(name: string): void {
    document.querySelectorAll(".tab").forEach((el) => el.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
    document.querySelector(`.tab[data-tab="${name}"]`)?.classList.add("active");
    document.querySelector(`.tab-panel[data-panel="${name}"]`)?.classList.add("active");
    if (name === "draw") openStudio();
    requestAnimationFrame(() => syncAllScrollSliders());
  }

  function bindChrome(): void {
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        if (pendingRecording && tab.dataset.tab !== "soundtrack") {
          pendingTab = tab.dataset.tab ?? null;
          $("unsavedRecordingModal").classList.remove("hidden");
          return;
        }
        switchEditorTab(tab.dataset.tab ?? "library");
      });
    });
    $("unsavedRecordingSave").addEventListener("click", () => {
      $("unsavedRecordingModal").classList.add("hidden");
      openSaveRecordingModal();
    });
    $("unsavedRecordingDiscard").addEventListener("click", () => {
      pendingRecording = null;
      $("unsavedRecordingModal").classList.add("hidden");
      renderPendingRecording();
      if (pendingTab) switchEditorTab(pendingTab);
      pendingTab = null;
    });
    $("unsavedRecordingCancel").addEventListener("click", () => {
      pendingTab = null;
      $("unsavedRecordingModal").classList.add("hidden");
    });
    $("saveRecordingCancel").addEventListener("click", () => $("saveRecordingModal").classList.add("hidden"));
    input("saveRecordingNewName").addEventListener("keydown", (event) => {
      if (event.key === "Enter") void commitPendingRecording("__new__");
    });
    $("audioTrackCancel").addEventListener("click", () => {
      pendingTrackPick = null;
      $("audioTrackModal").classList.add("hidden");
    });
    $("deleteSoundNo").addEventListener("click", () => {
      pendingSoundDelete = null;
      $("deleteSoundModal").classList.add("hidden");
    });
    $("deleteSoundYes").addEventListener("click", async () => {
      const target = pendingSoundDelete;
      pendingSoundDelete = null;
      $("deleteSoundModal").classList.add("hidden");
      if (!target) return;
      pushHistory();
      if (target.kind === "soundtrack") {
        project.soundtrack = project.soundtrack.filter((item) => item.id !== target.id);
      } else {
        deviceSounds = deviceSounds.filter((item) => item.id !== target.id);
        project.customSfx = project.customSfx.filter((item) => item.id !== target.id);
        await persistSoundLibrary();
      }
      markDirty();
      renderSoundtrack();
      renderSfx();
    });
    $("btnFrameBack").addEventListener("click", () => stepFrame(-1));
    $("btnFrameForward").addEventListener("click", () => stepFrame(1));
    $("btnPlayPause").addEventListener("click", () => {
      if (playing) {
        pause();
        renderAll();
      } else play();
    });
    $("btnJumpStart").addEventListener("click", () => {
      pause();
      time = 0;
      renderAll();
    });
    $("btnCameraMode").addEventListener("click", () => {
      cameraMode = !cameraMode;
      $("btnCameraMode").classList.toggle("active", cameraMode);
      if (cameraMode) ensureCameraClip();
      renderAll();
    });
    $("camZoomIn").addEventListener("click", () => {
      cameraMode = true;
      $("btnCameraMode").classList.add("active");
      const camera = currentCamera();
      camera.zoom = clamp(camera.zoom * 1.18, CAM_ZOOM_MIN, CAM_ZOOM_MAX);
      recordCamera(camera, true);
    });
    $("camZoomOut").addEventListener("click", () => {
      cameraMode = true;
      $("btnCameraMode").classList.add("active");
      const camera = currentCamera();
      camera.zoom = clamp(camera.zoom / 1.18, CAM_ZOOM_MIN, CAM_ZOOM_MAX);
      recordCamera(camera, true);
    });
    $("camReset").addEventListener("click", resetCameraView);
    $("camResetLevel").addEventListener("click", () => {
      cameraMode = true;
      $("btnCameraMode").classList.add("active");
      resetCameraLevel();
    });
    $("btnEraseClip").addEventListener("click", eraseSelected);
    $("btnAddKeyframe").addEventListener("click", () => addKeyframeAtPlayhead());
    $("btnEraseKeyframe").addEventListener("click", () => deleteKeyframeAt());
    $("btnPrevKey").addEventListener("click", () => jumpKeyframe(-1));
    $("btnNextKey").addEventListener("click", () => jumpKeyframe(1));
    $("btnSplitClip").addEventListener("click", splitSelected);
    $("btnToggleLock").addEventListener("click", () => {
      const track = selectedLockTrack();
      if (!track) return;
      pushHistory();
      track.locked = !track.locked;
      markDirty();
      renderAll();
    });
    $("btnUndo").addEventListener("click", undo);
    $("btnRedo").addEventListener("click", redo);
    $("btnHome").addEventListener("click", () => {
      void saveNow()
        .then(() => cloudUi?.leaveEditor())
        .then(() => showHome());
    });
    $("btnFile").addEventListener("click", (event) => {
      event.stopPropagation();
      $("fileMenu").classList.toggle("hidden");
    });
    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!$("fileMenu").contains(target) && target !== $("btnFile")) {
        $("fileMenu").classList.add("hidden");
        $("fileExportMenu").classList.add("hidden");
      }
      if (!$("exportMenu").contains(target) && target !== $("btnExport")) $("exportMenu").classList.add("hidden");
      if (!$("studioExportMenu").contains(target) && target !== $("btnStudioExport")) $("studioExportMenu").classList.add("hidden");
      if (!$("trackMenu").contains(target) && target !== timeline) $("trackMenu").classList.add("hidden");
      if (!$("transitionPopover").contains(target) && target !== timeline) $("transitionPopover").classList.add("hidden");
    });
    $("fileMenu").addEventListener("click", (event) => event.stopPropagation());
    $("exportMenu").addEventListener("click", (event) => event.stopPropagation());
    $("studioExportMenu").addEventListener("click", (event) => event.stopPropagation());
    $("menuSave").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      void saveNow(true);
    });
    $("menuLoad").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      void saveNow()
        .then(() => cloudUi?.leaveEditor())
        .then(() => showHome());
    });
    $("menuNew").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      $("newModal").classList.remove("hidden");
    });
    $("menuSample").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      setProject(createSampleProject());
    });
    $("menuExportBackup").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
      downloadBlob(blob, `${project.title.replace(/[^\w\-]+/g, "_") || "project"}.json`);
    });
    $("menuSettings").addEventListener("click", openSettings);
    const openNewProject = (aspect: Aspect) => {
      const radio = document.querySelector(`input[name="aspect"][value="${aspect}"]`) as HTMLInputElement | null;
      if (radio) radio.checked = true;
      $("newModal").classList.remove("hidden");
    };
    $("homeNew").addEventListener("click", () => openNewProject("landscape"));
    $("homeNewPortrait").addEventListener("click", () => openNewProject("portrait"));
    $("homeSample").addEventListener("click", () => setProject(createSampleProject()));
    $("homeSettings").addEventListener("click", openSettings);
    $("homeNewFolder").addEventListener("click", () => {
      const name = window.prompt("Folder name", "My Folder");
      if (!name) return;
      const folder: Folder = { id: uid("folder"), name: name.trim() || "Folder", createdAt: Date.now() };
      void saveFolder(folder).then(() => renderHome());
    });
    $("cancelNew").addEventListener("click", () => $("newModal").classList.add("hidden"));
    $("createProject").addEventListener("click", () => {
      const aspect = (document.querySelector('input[name="aspect"]:checked') as HTMLInputElement).value as Aspect;
      const folderId = activeFolderId === "all" ? null : activeFolderId;
      setProject(createEmptyProject(input("newTitle").value, aspect, folderId));
      $("newModal").classList.add("hidden");
    });
    $("closeSettings").addEventListener("click", () => $("settingsModal").classList.add("hidden"));
    document.querySelectorAll<HTMLInputElement>('input[name="themeChoice"]').forEach((el) => {
      el.addEventListener("change", () => {
        if (!el.checked) return;
        theme = el.value === "light" ? "light" : "dark";
        saveTheme(theme);
        applyTheme(theme);
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#081525" : "#f7f4ec");
        renderAll();
      });
    });
    $("resetShortcuts").addEventListener("click", () => {
      shortcuts = { ...DEFAULT_SHORTCUTS };
      saveShortcuts(shortcuts);
      renderShortcuts();
    });
    $("projectTitleBtn").addEventListener("click", () => {
      const name = window.prompt("Rename project", project.title);
      if (!name) return;
      pushHistory();
      project.title = name.trim() || project.title;
      markDirty();
      void cloudUi?.renameIfNeeded(project);
    });
    $("btnAddText").addEventListener("click", () => {
      const track = targetTrack("text");
      if (track.locked) {
        toast("Unlock the track to add clips");
        return;
      }
      pushHistory();
      const clip = makeClip({
        name: "Pop-in text",
        start: time,
        duration: 1.8,
        text: "HELLO!",
        textStyle: "comic",
        transform: defaultTransform(project, { y: 140 }),
      });
      track.clips.push(clip);
      selectedClipId = clip.id;
      selectedTrackId = track.id;
      markDirty();
      renderAll();
    });
    $("placeAsset").addEventListener("click", placeSelectedAsset);
    $("placePhoto").addEventListener("click", placeSelectedAsset);
    input("timelineZoom").addEventListener("input", () => {
      pxPerSec = Number(input("timelineZoom").value);
      renderTimeline();
    });
    input("importJson").addEventListener("change", async () => {
      const file = input("importJson").files?.[0];
      if (!file) return;
      const parsed = migrateProject(JSON.parse(await file.text()));
      if (!parsed) throw new Error("That backup file is not an Artistry Animate project.");
      parsed.id = uid("project");
      setProject(parsed);
    });
    const closeExportMenus = () => {
      $("fileMenu").classList.add("hidden");
      $("fileExportMenu").classList.add("hidden");
      $("exportMenu").classList.add("hidden");
    };
    const runVideoExport = async () => {
      closeExportMenus();
      pause();
      $("exportModal").classList.remove("hidden");
      try {
        await preloadAudio();
        const result = await exportProjectVideo(project, (value, label) => {
          ($("exportBar") as HTMLElement).style.width = `${Math.round(value * 100)}%`;
          $("exportLabel").textContent = label;
        });
        downloadBlob(result.blob, result.filename);
        if (result.notice) {
          $("exportLabel").textContent = result.notice;
          await new Promise((resolve) => window.setTimeout(resolve, 2800));
        }
      } catch (error) {
        $("exportLabel").textContent = error instanceof Error ? error.message : "Export failed";
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
      }
      $("exportModal").classList.add("hidden");
    };
    const runFrameExport = async (kind: "jpeg" | "png") => {
      closeExportMenus();
      pause();
      await preloadAudio();
      await new Promise<void>((resolve) => preloadProject(project, () => resolve()));
      const result = await exportProjectFrame(project, time, kind);
      downloadBlob(result.blob, result.filename);
    };
    $("btnExport").addEventListener("click", (event) => {
      event.stopPropagation();
      $("fileMenu").classList.add("hidden");
      $("exportMenu").classList.toggle("hidden");
    });
    $("menuExportToggle").addEventListener("click", () => {
      $("fileExportMenu").classList.toggle("hidden");
    });
    document.querySelectorAll<HTMLButtonElement>("[data-export]").forEach((item) => {
      item.addEventListener("click", () => {
        const kind = item.dataset.export;
        if (kind === "video") void runVideoExport();
        else if (kind === "jpeg" || kind === "png") void runFrameExport(kind);
      });
    });
    $("btnStudioExport").addEventListener("click", (event) => {
      event.stopPropagation();
      $("studioExportMenu").classList.toggle("hidden");
    });
    document.querySelectorAll<HTMLButtonElement>("[data-studio-export]").forEach((item) => {
      item.addEventListener("click", () => {
        const kind = item.dataset.studioExport as "jpeg" | "png" | "transparent";
        $("studioExportMenu").classList.add("hidden");
        const base = (input("saveName").value.trim() || "drawing").replace(/[^\w\-]+/g, "_") || "drawing";
        void pad.exportImage(kind).then((blob) => {
          const filename =
            kind === "jpeg" ? `${base}.jpg` : kind === "transparent" ? `${base}-transparent.png` : `${base}.png`;
          downloadBlob(blob, filename);
        });
      });
    });
    $("transitionPopover").querySelectorAll("button").forEach((item) => {
      item.addEventListener("click", () => {
        const hit = transitionClipId ? findClip(project, transitionClipId) : null;
        if (!hit) return;
        pushHistory();
        hit.clip.transitionOut = (item as HTMLButtonElement).dataset.transition as TransitionKind;
        $("transitionPopover").classList.add("hidden");
        markDirty();
        renderAll();
      });
    });
    window.addEventListener("keydown", (event) => {
      if (capturingShortcut) {
        event.preventDefault();
        if (capturingShortcut !== "rotateModifier" && capturingShortcut !== "timelineScrollModifier") {
          const key = event.code === "Space" ? "Space" : event.key.length === 1 ? event.key.toLowerCase() : event.key;
          shortcuts[capturingShortcut] = key as never;
          saveShortcuts(shortcuts);
        }
        capturingShortcut = null;
        renderShortcuts();
        return;
      }
      if (event.key === "Escape") closeItemMenu();
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (view !== "editor") return;
      if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && $("drawStudio").classList.contains("hidden")) {
        event.preventDefault();
        stepFrame(event.key === "ArrowRight" ? 1 : -1);
        return;
      }
      if (!$("drawStudio").classList.contains("hidden")) {
        if (event.code === "Space") {
          event.preventDefault();
          pad.setSpacePan(true);
          return;
        }
        if ((event.ctrlKey || event.metaKey) && eventMatchesKey(event, shortcuts.undo) && !event.shiftKey) {
          event.preventDefault();
          pad.undo();
          return;
        }
        if ((event.ctrlKey || event.metaKey) && (eventMatchesKey(event, shortcuts.redo) || (event.shiftKey && eventMatchesKey(event, shortcuts.undo)))) {
          event.preventDefault();
          pad.redo();
          return;
        }
      }
      if (eventMatchesKey(event, shortcuts.playPause) && $("drawStudio").classList.contains("hidden")) {
        event.preventDefault();
        if (playing) {
          pause();
          renderAll();
        } else play();
      }
      if ((event.ctrlKey || event.metaKey) && eventMatchesKey(event, shortcuts.undo) && !event.shiftKey) {
        event.preventDefault();
        undo();
      }
      if ((event.ctrlKey || event.metaKey) && (eventMatchesKey(event, shortcuts.redo) || (event.shiftKey && eventMatchesKey(event, shortcuts.undo)))) {
        event.preventDefault();
        redo();
      }
      if (eventMatchesKey(event, shortcuts.prevKeyframe)) jumpKeyframe(-1);
      if (eventMatchesKey(event, shortcuts.nextKeyframe)) jumpKeyframe(1);
      if (eventMatchesKey(event, shortcuts.deleteClip)) eraseSelected();
      if (eventMatchesKey(event, shortcuts.eraseKeyframe)) deleteKeyframeAt();
    });
    window.addEventListener("keyup", (event) => {
      if (event.code === "Space") pad.setSpacePan(false);
    });
    const redrawForDisplay = () => {
      renderStage();
      renderTimeline();
      if (!$("drawStudio").classList.contains("hidden")) pad.refreshView();
    };
    window.addEventListener("resize", redrawForDisplay);
    window.visualViewport?.addEventListener("resize", redrawForDisplay);
    const watchPixelRatio = () => {
      const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener("change", () => {
        redrawForDisplay();
        watchPixelRatio();
      }, { once: true });
    };
    watchPixelRatio();
    void document.fonts?.ready.then(() => renderTimeline());
    const observer = new ResizeObserver(() => renderStage());
    observer.observe($("stageFrame"));
  }

  async function boot(): Promise<void> {
    applyTheme(theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#081525" : "#f7f4ec");
    const version = document.querySelector("[data-testid='settings-version']");
    if (version) version.textContent = `Artistry Animate ${APP_VERSION}`;
    const homeVersion = document.querySelector("[data-testid='home-version']");
    if (homeVersion) homeVersion.textContent = APP_VERSION;
    (window as unknown as { __aaWiggle?: unknown }).__aaWiggle = { makeWiggleFrames };
    (window as unknown as { __aaStudio?: unknown }).__aaStudio = {
      canvasSize: () => pad.canvasPixelSize,
      zoom: () => pad.zoomPercent,
      fitScale: () => pad.fitScale,
      color: () => pad.color,
      opacity: () => pad.opacity,
      sample: (x: number, y: number) => pad.sampleArtPixel(x, y),
      pointFromClient: (x: number, y: number) => pad.canvasPointFromClient(x, y),
    };
    (window as unknown as { __aaLipsync?: unknown }).__aaLipsync = {
      analyzeVisemeAt,
      setAudioBuffer,
      mouthIndexFor: (rig: unknown, project: unknown, time: number, characterTrack?: unknown) =>
        mouthIndexFor(rig as never, project as never, time, getAudioBuffer, characterTrack as never),
    };
    const library = await loadSoundLibrary();
    deviceSounds = library.sounds;
    deviceCategories = library.categories;
    const stickers = await loadStickerLibrary();
    deviceStickers = stickers.stickers;
    deviceStickerCategories = stickers.categories;
    let stickersChanged = false;
    for (const sticker of deviceStickers) {
      try {
        if (await prepareLibrarySticker(sticker)) stickersChanged = true;
      } catch {
        /* Leave a sticker that cannot be downloaded; export will skip drawing it safely. */
      }
    }
    if (stickersChanged) await persistStickerLibrary();
    const creditList = $("soundCreditList");
    for (const sound of LIBRARY_SOUNDS) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = sound.sourcePage;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `${sound.name} — ${sound.sourcePage.replace(/^https:\/\//, "")}`;
      item.append(link);
      creditList.append(item);
    }
    bindInspector();
    bindStage();
    bindTimeline();
    bindItemMenu();

    bindDraw();
    bindSoundtrack();
    bindChrome();
    bindSplit();
    bindScrollSliders();
    cloudUi = new CloudUi({
      getProject: () => project,
      applyProject: (next) => {
        if (next.id === project.id) {
          project.driveFolderId = next.driveFolderId;
          project.cloudModifiedTime = next.cloudModifiedTime;
          project.cloudUpdatedAt = next.cloudUpdatedAt;
          project.cloudAssetHashes = next.cloudAssetHashes;
          project.deviceName = next.deviceName;
        } else {
          setProject(next, view === "editor");
        }
      },
      saveLocal: () => saveNow(),
      toast,
      showHome,
      openProject: (next) => setProject(next, true),
      makeThumbnail: async (target) => {
        const canvas = document.createElement("canvas");
        renderProject(canvas, target, 0);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) return null;
        return new Uint8Array(await blob.arrayBuffer());
      },
      isEditor: () => view === "editor",
    });
    await cloudUi.init();
    await listProjectSummaries();
    showHome();
  }

  void boot();
}
