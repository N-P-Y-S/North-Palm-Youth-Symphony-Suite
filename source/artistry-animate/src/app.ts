import { STARTER_SFX, MicMeter, decodeAudio, paintWaveform, playSfx } from "./audio";
import { loadProject, saveProject } from "./db";
import { DrawingPad } from "./drawing";
import { exportProjectVideo } from "./export";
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
import { migrateProject } from "./migrate";
import { createEmptyProject, createSampleProject, defaultTransform, makeClip } from "./project";
import {
  canvasPoint,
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
import { makeWiggleFrames } from "./stick";
import type {
  Aspect,
  Asset,
  CameraState,
  Clip,
  CustomSfx,
  Interp,
  MouthShape,
  Project,
  SoundtrackItem,
  Track,
  Transform,
} from "./types";
import { HANDLE_W, HEADER_H, LABEL_W, PLAYHEAD_GRAB, ROW_H } from "./types";

const COLORS = ["#1a1a1a", "#2f6fed", "#e23b3b", "#2f9e62", "#f0b429", "#ffffff", "#7a4b2a", "#8b5cf6"];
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

export function startApp(): void {
  const stage = $("stageCanvas") as HTMLCanvasElement;
  const timeline = $("timelineCanvas") as HTMLCanvasElement;
  const drawCanvas = $("drawCanvas") as HTMLCanvasElement;
  const pad = new DrawingPad(drawCanvas);

  let project: Project = createSampleProject();
  let time = 0;
  let playing = false;
  let playStarted = 0;
  let playOffset = 0;
  let selectedAssetId: string | null = null;
  let selectedClipId: string | null = null;
  let pxPerSec = 80;
  let saveTimer = 0;
  let cameraMode = false;
  let currentInterp: Interp = "smooth";
  let editingAssetId: string | null = null;
  let studioMouths: MouthShape[] = [];
  const audioCtx = new AudioContext();
  const liveSources: AudioBufferSourceNode[] = [];
  const mic = new MicMeter();
  let recorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];
  let previewAudio: HTMLAudioElement | null = null;

  const stageDrag = {
    mode: "" as "" | "move" | "rotate" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w" | "camera",
    startX: 0,
    startY: 0,
    orig: { x: 0, y: 0, scale: 1, rotation: 0 } as Transform,
    origCam: defaultCamera(),
    moved: false,
  };

  const timelineDrag = {
    clipId: "" as string,
    mode: "" as "" | "move" | "start" | "end" | "scrub",
    startX: 0,
    origStart: 0,
    origDuration: 0,
    origOffset: 0,
    moved: false,
  };

  const pointers = new Map<number, { x: number; y: number }>();
  let pinchStart = 0;
  let pinchZoom = 1;

  function duration(): number {
    return projectDuration(project);
  }

  function markDirty(): void {
    project.updatedAt = Date.now();
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      void saveProject(project);
    }, 350);
    $("projectTitleLabel").textContent = project.title;
    $("aspectLabel").textContent = project.aspect === "portrait" ? "9:16" : "16:9";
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

  function setProject(next: Project, hideWelcome = true): void {
    pause();
    project = next;
    time = 0;
    selectedClipId = null;
    selectedAssetId = project.assets[0]?.id ?? null;
    cameraMode = false;
    $("btnCameraMode").classList.remove("active");
    preloadProject(project, () => renderAll());
    if (hideWelcome) $("welcome").classList.add("hidden");
    input("talkSensitivity").value = String(project.talkSensitivity);
    markDirty();
    void preloadAudio().then(() => renderAll());
    renderAll();
  }

  function currentSelection(): { track: Track; clip: Clip } | null {
    return selectedClipId ? findClip(project, selectedClipId) : null;
  }

  function ensureCameraClip(): Clip {
    const track = project.tracks.find((item) => item.kind === "camera");
    if (!track) throw new Error("Missing camera track");
    let clip = track.clips.find((item) => time >= item.start && time < item.start + item.duration);
    if (!clip) {
      clip = makeClip({
        name: "Camera",
        start: 0,
        duration: Math.max(duration(), 8),
        transform: defaultTransform(project),
        cameraKeyframes: [{ t: 0, camera: defaultCamera(), interp: "smooth" }],
      });
      track.clips.push(clip);
    }
    selectedClipId = clip.id;
    return clip;
  }

  function currentCamera(): CameraState {
    const track = project.tracks.find((item) => item.kind === "camera");
    const clip = track?.clips.find((item) => time >= item.start && time < item.start + item.duration);
    return clip ? cameraAtClip(clip, time) : defaultCamera();
  }

  function recordCamera(camera: CameraState): void {
    const clip = ensureCameraClip();
    upsertCameraKeyframe(clip, time, camera, currentInterp);
    markDirty();
    renderAll();
  }

  function renderLibrary(): void {
    const poseGrid = $("poseGrid");
    const propGrid = $("propGrid");
    const photoGrid = $("photoGrid");
    const studioLibrary = $("studioLibrary");
    poseGrid.innerHTML = "";
    propGrid.innerHTML = "";
    photoGrid.innerHTML = "";
    studioLibrary.innerHTML = "";
    for (const asset of project.assets) {
      const card = makeAssetCard(asset);
      if (asset.kind === "pose") poseGrid.append(card);
      else if (asset.kind === "photo") photoGrid.append(card);
      else propGrid.append(card);
      if (asset.kind !== "photo") studioLibrary.append(makeAssetCard(asset, true));
    }
  }

  function makeAssetCard(asset: Asset, forStudio = false): HTMLButtonElement {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `asset-card${asset.id === selectedAssetId ? " selected" : ""}`;
    card.dataset.testid = `asset-${asset.name}`;
    card.innerHTML = `<img alt="" src="${asset.src}" /><span>${asset.name}</span>`;
    card.addEventListener("click", () => {
      selectedAssetId = asset.id;
      if (forStudio) {
        void pad.loadFromSrc(asset.src);
        editingAssetId = asset.id;
        input("saveName").value = asset.name;
        studioMouths = asset.mouthRig?.shapes.map((shape) => ({ ...shape })) ?? [];
        if (asset.mouthRig) pad.mouthRegion = { ...asset.mouthRig.region };
        renderMouthThumbs();
      }
      renderLibrary();
    });
    return card;
  }

  function renderSfx(): void {
    const list = $("sfxList");
    list.innerHTML = "";
    for (const sfx of STARTER_SFX) {
      const row = document.createElement("div");
      row.className = "sfx-row";
      row.innerHTML = `<span>${sfx.name}</span>`;
      const preview = document.createElement("button");
      preview.type = "button";
      preview.textContent = "Preview";
      preview.addEventListener("click", () => {
        void audioCtx.resume();
        playSfx(audioCtx, sfx.id);
      });
      const add = document.createElement("button");
      add.type = "button";
      add.textContent = "Add";
      add.dataset.testid = `add-sfx-${sfx.id}`;
      add.addEventListener("click", () => addSfx(sfx.id, sfx.name));
      row.append(preview, add);
      list.append(row);
    }
    const custom = $("customSfxList");
    custom.innerHTML = "";
    for (const sfx of project.customSfx) {
      const row = document.createElement("div");
      row.className = "sfx-row";
      row.innerHTML = `<span>${sfx.name}</span>`;
      const preview = document.createElement("button");
      preview.type = "button";
      preview.textContent = "Preview";
      preview.addEventListener("click", () => playSrc(sfx.src));
      const add = document.createElement("button");
      add.type = "button";
      add.textContent = "Add";
      add.addEventListener("click", () => addSfx("custom", sfx.name, sfx.src, sfx.duration, sfx.id));
      row.append(preview, add);
      custom.append(row);
    }
  }

  function renderSoundtrack(): void {
    const list = $("soundtrackList");
    list.innerHTML = "";
    if (project.soundtrack.length === 0) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "No soundtrack clips yet. Record a voice or upload audio.";
      list.append(empty);
      return;
    }
    for (const item of project.soundtrack) {
      const card = document.createElement("div");
      card.className = "sound-card";
      card.draggable = true;
      card.dataset.testid = `soundtrack-${item.name}`;
      card.innerHTML = `<strong>${item.name}</strong><span class="hint">${item.duration.toFixed(1)}s · drag onto the timeline</span>`;
      const row = document.createElement("div");
      row.className = "row";
      const preview = document.createElement("button");
      preview.type = "button";
      preview.textContent = "Preview";
      preview.addEventListener("click", () => playSrc(item.src));
      const add = document.createElement("button");
      add.type = "button";
      add.className = "primary";
      add.textContent = "Add into animation";
      add.dataset.testid = "add-soundtrack";
      add.addEventListener("click", () => addSoundtrackClip(item));
      row.append(preview, add);
      card.append(row);
      card.addEventListener("dragstart", (event) => {
        event.dataTransfer?.setData("text/soundtrack-id", item.id);
      });
      list.append(card);
    }
  }

  function playSrc(src: string): void {
    previewAudio?.pause();
    previewAudio = new Audio(src);
    void previewAudio.play();
  }

  function addSfx(id: Clip["sfxId"], name: string, audioSrc?: string, audioDuration?: number, customSfxId?: string): void {
    const track = project.tracks.find((item) => item.kind === "sfx");
    if (!track) return;
    const clip = makeClip({
      name,
      start: time,
      duration: audioDuration ?? 0.6,
      sfxId: id,
      audioSrc,
      audioDuration,
      customSfxId,
      transform: defaultTransform(project),
    });
    track.clips.push(clip);
    selectedClipId = clip.id;
    markDirty();
    renderAll();
  }

  function addSoundtrackClip(item: SoundtrackItem, start = time): void {
    const track = project.tracks.find((entry) => entry.kind === "voice");
    if (!track) return;
    const clip = makeClip({
      name: item.name,
      start,
      duration: item.duration,
      audioSrc: item.src,
      audioDuration: item.duration,
      soundtrackId: item.id,
      transform: defaultTransform(project),
    });
    track.clips.push(clip);
    selectedClipId = clip.id;
    markDirty();
    renderAll();
  }

  function placeSelectedAsset(): void {
    const asset = project.assets.find((item) => item.id === selectedAssetId);
    if (!asset) return;
    const kind = asset.kind === "pose" || asset.kind === "mouth" ? "character" : "prop";
    const track = project.tracks.find((item) => item.kind === kind);
    if (!track) return;
    const clip = makeClip({
      name: asset.name,
      start: time,
      duration: 2.4,
      assetId: asset.id,
      transform: defaultTransform(project, {
        y: project.height / 2 + (kind === "character" ? 40 : 0),
        scale: asset.kind === "photo" ? 0.45 : asset.kind === "pose" ? 1 : 0.8,
      }),
    });
    track.clips.push(clip);
    selectedClipId = clip.id;
    markDirty();
    renderAll();
  }

  function renderInspector(): void {
    const hit = currentSelection();
    $("selectionEmpty").hidden = Boolean(hit);
    $("inspector").hidden = !hit;
    if (!hit) return;
    input("clipName").value = hit.clip.name;
    $("textFields").hidden = hit.track.kind !== "text";
    if (hit.track.kind === "text") {
      input("clipText").value = hit.clip.text ?? "";
      select("clipTextStyle").value = hit.clip.textStyle ?? "comic";
    }
    $("interpSmooth").classList.toggle("active", currentInterp === "smooth");
    $("interpSnap").classList.toggle("active", currentInterp === "snap");
    const list = $("keyframeList");
    list.innerHTML = "";
    const keys =
      hit.track.kind === "camera"
        ? (hit.clip.cameraKeyframes ?? []).map((key) => ({ t: key.t, interp: key.interp }))
        : hit.clip.keyframes.map((key) => ({ t: key.t, interp: key.interp }));
    for (const key of keys) {
      const row = document.createElement("div");
      row.className = "key-row";
      row.innerHTML = `<span>${(hit.clip.start + key.t).toFixed(2)}s · ${key.interp === "snap" ? "Snap" : "Glide"}</span>`;
      const jump = document.createElement("button");
      jump.type = "button";
      jump.textContent = "Jump";
      jump.addEventListener("click", () => {
        time = hit.clip.start + key.t;
        renderAll();
      });
      row.append(jump);
      list.append(row);
    }
  }

  function clipColor(track: Track, selected: boolean): string {
    if (selected) return "#1f6feb";
    if (track.kind === "sfx") return "#2f9e62";
    if (track.kind === "voice") return "#7a4b2a";
    if (track.kind === "camera") return "#8b5cf6";
    if (track.kind === "text") return "#d97706";
    return "#5b8def";
  }

  function renderTimeline(): void {
    const tracks = project.tracks;
    const width = Math.max(900, LABEL_W + duration() * pxPerSec + 80);
    const height = HEADER_H + tracks.length * ROW_H + 8;
    timeline.width = width;
    timeline.height = height;
    const ctx = timeline.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#f7fafc";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#17324d";
    ctx.fillRect(0, 0, width, HEADER_H);
    ctx.fillStyle = "#fff";
    ctx.font = "12px Segoe UI, sans-serif";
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
      ctx.fillStyle = index % 2 ? "#eef3f8" : "#ffffff";
      ctx.fillRect(0, y, width, ROW_H);
      ctx.fillStyle = "#334155";
      ctx.fillText(track.name, 8, y + 24);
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
        ctx.fillText(clip.name, x + 10, y + 24, w - 18);
        const marks =
          track.kind === "camera"
            ? clip.cameraKeyframes ?? []
            : track.kind === "character" || track.kind === "prop" || track.kind === "text"
              ? clip.keyframes
              : [];
        for (const key of marks) {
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
        if (clip.id === selectedClipId) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x, y + 8, 6, ROW_H - 16);
          ctx.fillRect(x + w - 6, y + 8, 6, ROW_H - 16);
        }
      }
    });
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
  }

  function fitStage(): void {
    const frame = $("stageFrame");
    const rect = frame.getBoundingClientRect();
    const availW = Math.max(80, rect.width - 16);
    const availH = Math.max(80, rect.height - 16);
    const scale = Math.min(availW / project.width, availH / project.height);
    stage.style.width = `${Math.floor(project.width * scale)}px`;
    stage.style.height = `${Math.floor(project.height * scale)}px`;
  }

  function renderStage(): void {
    renderProject(stage, project, time, selectedClipId, cameraMode);
    fitStage();
    $("timeLabel").textContent = formatTime(time);
    $("btnPlayPause").textContent = playing ? "Pause" : "Play";
  }

  function renderAll(): void {
    renderLibrary();
    renderSfx();
    renderSoundtrack();
    renderInspector();
    renderTimeline();
    renderStage();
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
        if (clip.sfxId && clip.sfxId !== "custom") {
          playSfx(audioCtx, clip.sfxId, audioCtx.currentTime + Math.max(0, when));
        } else if (clip.audioSrc) {
          const buffer = await decodeAudio(audioCtx, clip.audioSrc);
          setAudioBuffer(clip.audioSrc, buffer);
          const source = audioCtx.createBufferSource();
          source.buffer = buffer;
          source.connect(audioCtx.destination);
          const delay = when < 0 ? -when : 0;
          source.start(
            audioCtx.currentTime + Math.max(0, when),
            (clip.audioOffset ?? 0) + delay,
            Math.max(0.02, clip.duration - delay),
          );
          liveSources.push(source);
        }
      }
    }
  }

  function play(): void {
    if (playing) return;
    playing = true;
    playOffset = time >= duration() ? 0 : time;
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

  function canvasXY(event: PointerEvent): { x: number; y: number } {
    const rect = timeline.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * timeline.width,
      y: ((event.clientY - rect.top) / rect.height) * timeline.height,
    };
  }

  function timelineHit(event: PointerEvent): { clip: Clip | null; track: Track | null; edge: "" | "start" | "end" } {
    const { x, y } = canvasXY(event);
    if (y < HEADER_H) return { clip: null, track: null, edge: "" };
    const index = Math.floor((y - HEADER_H) / ROW_H);
    const track = project.tracks[index] ?? null;
    if (!track) return { clip: null, track: null, edge: "" };
    for (const clip of [...track.clips].reverse()) {
      const cx = LABEL_W + clip.start * pxPerSec;
      const cw = Math.max(16, clip.duration * pxPerSec);
      if (x >= cx && x <= cx + cw) {
        const edge = x - cx < HANDLE_W ? "start" : cx + cw - x < HANDLE_W ? "end" : "";
        return { clip, track, edge };
      }
    }
    return { clip: null, track, edge: "" };
  }

  function nearPlayhead(x: number): boolean {
    return Math.abs(x - (LABEL_W + time * pxPerSec)) <= PLAYHEAD_GRAB;
  }

  function eraseSelected(): void {
    const hit = currentSelection();
    if (!hit) return;
    hit.track.clips = hit.track.clips.filter((clip) => clip.id !== hit.clip.id);
    selectedClipId = null;
    markDirty();
    renderAll();
  }

  function splitSelected(): void {
    const hit = currentSelection();
    if (!hit) return;
    const clip = hit.clip;
    if (time <= clip.start + 1 / 24 || time >= clip.start + clip.duration - 1 / 24) return;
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
      const parts = splitTransformKeys(clip, local);
      clip.keyframes = parts.left;
      right.keyframes = parts.right;
      clip.transform = cloneTransform(transformAt(clip, clip.start));
      right.transform = cloneTransform(transformAt(right, right.start));
    }
    clip.duration = local;
    hit.track.clips.push(right);
    selectedClipId = right.id;
    markDirty();
    renderAll();
  }

  function bindInspector(): void {
    input("clipName").addEventListener("change", () => {
      const hit = currentSelection();
      if (!hit) return;
      hit.clip.name = input("clipName").value;
      markDirty();
      renderAll();
    });
    input("clipText").addEventListener("change", () => {
      const hit = currentSelection();
      if (!hit) return;
      hit.clip.text = input("clipText").value;
      markDirty();
      renderAll();
    });
    select("clipTextStyle").addEventListener("change", () => {
      const hit = currentSelection();
      if (!hit) return;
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
    $("deleteKeyframe").addEventListener("click", () => {
      const hit = currentSelection();
      if (!hit) return;
      const local = time - hit.clip.start;
      if (hit.track.kind === "camera") {
        hit.clip.cameraKeyframes = (hit.clip.cameraKeyframes ?? []).filter((key) => Math.abs(key.t - local) > 1 / 48);
      } else {
        hit.clip.keyframes = hit.clip.keyframes.filter((key) => Math.abs(key.t - local) > 1 / 48);
        if (hit.clip.keyframes.length === 0) {
          hit.clip.keyframes = [{ t: 0, transform: cloneTransform(hit.clip.transform), interp: "smooth" }];
        }
      }
      markDirty();
      renderAll();
    });
  }

  function applyInterpToNearbyKey(): void {
    const hit = currentSelection();
    if (!hit) return;
    const local = time - hit.clip.start;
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

  function bindStage(): void {
    stage.addEventListener("pointerdown", (event) => {
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (cameraMode && pointers.size === 2) {
        const pts = [...pointers.values()];
        pinchStart = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
        pinchZoom = currentCamera().zoom;
        stageDrag.mode = "camera";
        return;
      }
      const point = canvasPoint(stage, event);
      if (cameraMode) {
        stageDrag.mode = "camera";
        stageDrag.startX = point.x;
        stageDrag.startY = point.y;
        stageDrag.origCam = cloneCamera(currentCamera());
        stageDrag.moved = false;
        return;
      }
      if (selectedClipId) {
        const handle = hitTestHandle(project, time, selectedClipId, point.x, point.y);
        if (handle) {
          const hit = currentSelection();
          if (!hit) return;
          stageDrag.mode = handle;
          stageDrag.orig = { ...transformAt(hit.clip, time) };
          stageDrag.startX = point.x;
          stageDrag.startY = point.y;
          stageDrag.moved = false;
          return;
        }
      }
      const hit = hitTest(project, time, point.x, point.y);
      if (!hit) {
        selectedClipId = null;
        renderAll();
        return;
      }
      selectedClipId = hit.clip.id;
      stageDrag.mode = "move";
      stageDrag.orig = { ...transformAt(hit.clip, time) };
      stageDrag.startX = point.x;
      stageDrag.startY = point.y;
      stageDrag.moved = false;
      renderAll();
    });
    stage.addEventListener("pointermove", (event) => {
      if (pointers.has(event.pointerId)) pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (cameraMode && pointers.size === 2 && pinchStart > 0) {
        const pts = [...pointers.values()];
        const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
        const camera = currentCamera();
        camera.zoom = clamp(pinchZoom * (dist / pinchStart), 0.4, 4);
        recordCamera(camera);
        return;
      }
      if (!stageDrag.mode) return;
      const point = canvasPoint(stage, event);
      if (stageDrag.mode === "camera") {
        const camera = cloneCamera(stageDrag.origCam);
        camera.panX = stageDrag.origCam.panX + (point.x - stageDrag.startX);
        camera.panY = stageDrag.origCam.panY + (point.y - stageDrag.startY);
        stageDrag.moved = true;
        const clip = ensureCameraClip();
        upsertCameraKeyframe(clip, time, camera, currentInterp);
        renderStage();
        renderTimeline();
        return;
      }
      const hit = currentSelection();
      if (!hit) return;
      const world = screenToWorld(project, time, point.x, point.y);
      const start = screenToWorld(project, time, stageDrag.startX, stageDrag.startY);
      const next = cloneTransform(stageDrag.orig);
      if (stageDrag.mode === "move") {
        next.x = stageDrag.orig.x + (world.x - start.x);
        next.y = stageDrag.orig.y + (world.y - start.y);
      } else if (stageDrag.mode === "rotate") {
        next.rotation = (Math.atan2(world.y - next.y, world.x - next.x) * 180) / Math.PI + 90;
      } else {
        const dist = Math.hypot(world.x - next.x, world.y - next.y);
        const origDist = Math.hypot(start.x - stageDrag.orig.x, start.y - stageDrag.orig.y) || 1;
        next.scale = clamp(stageDrag.orig.scale * (dist / origDist), 0.12, 6);
      }
      stageDrag.moved = true;
      upsertTransformKeyframe(hit.clip, time, next, currentInterp);
      renderStage();
      renderTimeline();
    });
    const end = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinchStart = 0;
      if (stageDrag.mode === "camera" && stageDrag.moved) markDirty();
      if (stageDrag.moved && stageDrag.mode !== "camera") markDirty();
      stageDrag.mode = "";
      stageDrag.moved = false;
    };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
    stage.addEventListener(
      "wheel",
      (event) => {
        if (!cameraMode) return;
        event.preventDefault();
        const camera = currentCamera();
        camera.zoom = clamp(camera.zoom * (event.deltaY < 0 ? 1.08 : 0.92), 0.4, 4);
        recordCamera(camera);
      },
      { passive: false },
    );
  }

  function bindTimeline(): void {
    timeline.style.touchAction = "none";
    timeline.addEventListener("pointerdown", (event) => {
      timeline.setPointerCapture(event.pointerId);
      const { x, y } = canvasXY(event);
      if (y < HEADER_H || nearPlayhead(x) || x < LABEL_W) {
        timelineDrag.mode = "scrub";
        timelineDrag.moved = false;
        time = clamp((x - LABEL_W) / pxPerSec, 0, duration());
        pause();
        renderAll();
        return;
      }
      const hit = timelineHit(event);
      if (hit.clip) {
        selectedClipId = hit.clip.id;
        if (hit.track?.kind === "camera") {
          cameraMode = true;
          $("btnCameraMode").classList.add("active");
        }
        timelineDrag.clipId = hit.clip.id;
        timelineDrag.mode = hit.edge || "move";
        timelineDrag.startX = event.clientX;
        timelineDrag.origStart = hit.clip.start;
        timelineDrag.origDuration = hit.clip.duration;
        timelineDrag.origOffset = hit.clip.audioOffset ?? 0;
        timelineDrag.moved = false;
        renderAll();
        return;
      }
      selectedClipId = null;
      renderAll();
    });
    timeline.addEventListener("pointermove", (event) => {
      if (!timelineDrag.mode) return;
      if (timelineDrag.mode === "scrub") {
        const { x } = canvasXY(event);
        time = clamp((x - LABEL_W) / pxPerSec, 0, duration());
        renderStage();
        renderTimeline();
        renderInspector();
        return;
      }
      const hit = selectedClipId ? findClip(project, selectedClipId) : null;
      if (!hit) return;
      const dx = (event.clientX - timelineDrag.startX) / pxPerSec;
      if (Math.abs(event.clientX - timelineDrag.startX) > 3) timelineDrag.moved = true;
      if (timelineDrag.mode === "move") hit.clip.start = Math.max(0, timelineDrag.origStart + dx);
      if (timelineDrag.mode === "start") {
        const next = clamp(timelineDrag.origStart + dx, 0, timelineDrag.origStart + timelineDrag.origDuration - 1 / 24);
        const delta = next - timelineDrag.origStart;
        hit.clip.duration = timelineDrag.origDuration - delta;
        hit.clip.start = next;
        if (hit.clip.audioSrc) hit.clip.audioOffset = Math.max(0, timelineDrag.origOffset + delta);
      }
      if (timelineDrag.mode === "end") {
        const maxDur = hit.clip.audioDuration
          ? Math.max(1 / 24, hit.clip.audioDuration - (hit.clip.audioOffset ?? 0))
          : 60;
        hit.clip.duration = clamp(timelineDrag.origDuration + dx, 1 / 24, maxDur);
      }
      renderTimeline();
      renderStage();
    });
    const end = () => {
      if (timelineDrag.moved && timelineDrag.mode !== "scrub") markDirty();
      timelineDrag.mode = "";
      timelineDrag.moved = false;
    };
    timeline.addEventListener("pointerup", end);
    timeline.addEventListener("pointercancel", end);
    timeline.addEventListener("dragover", (event) => event.preventDefault());
    timeline.addEventListener("drop", (event) => {
      event.preventDefault();
      const id = event.dataTransfer?.getData("text/soundtrack-id");
      const item = project.soundtrack.find((entry) => entry.id === id);
      if (!item) return;
      const rect = timeline.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * timeline.width;
      addSoundtrackClip(item, clamp((x - LABEL_W) / pxPerSec, 0, duration()));
    });
  }

  function openStudio(asset?: Asset): void {
    $("drawStudio").classList.remove("hidden");
    document.querySelectorAll(".tab").forEach((el) => el.classList.remove("active"));
    document.querySelector('.tab[data-tab="draw"]')?.classList.add("active");
    document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
    document.querySelector('.tab-panel[data-panel="draw"]')?.classList.add("active");
    if (asset) {
      void pad.loadFromSrc(asset.src);
      editingAssetId = asset.id;
      input("saveName").value = asset.name;
      studioMouths = asset.mouthRig?.shapes.map((shape) => ({ ...shape })) ?? [];
      if (asset.mouthRig) pad.mouthRegion = { ...asset.mouthRig.region };
    }
    renderMouthThumbs();
    renderLibrary();
  }

  function renderMouthThumbs(): void {
    const box = $("mouthThumbs");
    box.innerHTML = "";
    studioMouths.forEach((shape, index) => {
      const img = document.createElement("img");
      img.src = shape.src;
      img.alt = shape.name;
      img.title = `Mouth ${index + 1}`;
      box.append(img);
    });
  }

  function bindDraw(): void {
    const swatches = $("swatches");
    COLORS.forEach((color, index) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = `swatch${index === 0 ? " active" : ""}`;
      swatch.style.background = color;
      swatch.addEventListener("click", () => {
        pad.color = color;
        swatches.querySelectorAll(".swatch").forEach((el) => el.classList.remove("active"));
        swatch.classList.add("active");
      });
      swatches.append(swatch);
    });
    $("toolPen").addEventListener("click", () => {
      pad.setTool("pen");
      $("toolPen").classList.add("active");
      $("toolEraser").classList.remove("active");
      $("toolMouth").classList.remove("active");
    });
    $("toolEraser").addEventListener("click", () => {
      pad.setTool("eraser");
      $("toolEraser").classList.add("active");
      $("toolPen").classList.remove("active");
      $("toolMouth").classList.remove("active");
    });
    $("toolMouth").addEventListener("click", () => {
      pad.setTool("lasso");
      $("toolMouth").classList.add("active");
      $("toolPen").classList.remove("active");
      $("toolEraser").classList.remove("active");
    });
    $("penSizes").querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        pad.size = Number((button as HTMLButtonElement).dataset.size);
        $("penSizes").querySelectorAll("button").forEach((el) => el.classList.remove("active"));
        button.classList.add("active");
        pad.setTool("pen");
      });
    });
    $("eraserSizes").querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        pad.size = Number((button as HTMLButtonElement).dataset.size);
        $("eraserSizes").querySelectorAll("button").forEach((el) => el.classList.remove("active"));
        button.classList.add("active");
        pad.setTool("eraser");
        $("toolEraser").classList.add("active");
        $("toolPen").classList.remove("active");
      });
    });
    $("drawUndo").addEventListener("click", () => pad.undo());
    $("drawRedo").addEventListener("click", () => pad.redo());
    $("eraseAll").addEventListener("click", () => pad.clear());
    input("onionToggle").addEventListener("change", () => {
      pad.setOnion(pad.lastSavedSrc, input("onionToggle").checked);
    });
    $("saveMouthShape").addEventListener("click", () => {
      if (!pad.mouthRegion) return;
      const src = pad.extractRegion(pad.mouthRegion);
      studioMouths.push({ id: uid("mouth"), name: `Mouth ${studioMouths.length + 1}`, src });
      renderMouthThumbs();
    });
    $("addMouthShape").addEventListener("click", () => {
      pad.clearMouthZone();
    });
    const saveAsset = async (overwrite: boolean) => {
      const kind = select("saveKind").value === "prop" ? "prop" : "pose";
      const name = input("saveName").value.trim() || (kind === "pose" ? "Custom Pose" : "Custom Prop");
      const src = pad.toDataUrl();
      const mouthRig =
        studioMouths.length > 0 && pad.mouthRegion
          ? { region: { ...pad.mouthRegion }, bodySrc: pad.bodyWithoutMouth(), shapes: studioMouths.map((shape) => ({ ...shape })) }
          : undefined;
      if (overwrite && editingAssetId) {
        const asset = project.assets.find((item) => item.id === editingAssetId);
        if (asset) {
          asset.name = name;
          asset.src = src;
          asset.kind = kind;
          asset.mouthRig = mouthRig;
          asset.frames = input("drawWiggle").checked ? await makeWiggleFrames(src) : undefined;
        }
      } else {
        const asset: Asset = {
          id: uid("asset"),
          name,
          kind,
          src,
          frames: input("drawWiggle").checked ? await makeWiggleFrames(src) : undefined,
          mouthRig,
        };
        project.assets.push(asset);
        selectedAssetId = asset.id;
        editingAssetId = asset.id;
      }
      pad.lastSavedSrc = src;
      pad.setOnion(src, input("onionToggle").checked);
      markDirty();
      renderLibrary();
    };
    $("saveDrawing").addEventListener("click", () => void saveAsset(false));
    $("overwriteDrawing").addEventListener("click", () => void saveAsset(true));
    $("loadFromLibrary").addEventListener("click", () => {
      $("studioLibrary").scrollIntoView({ behavior: "smooth" });
    });
    $("openStudio").addEventListener("click", () => openStudio());
    $("closeStudio").addEventListener("click", () => $("drawStudio").classList.add("hidden"));
    $("editAsset").addEventListener("click", () => {
      const asset = project.assets.find((item) => item.id === selectedAssetId);
      if (asset) openStudio(asset);
    });
    input("libraryWiggle").addEventListener("change", async () => {
      const on = input("libraryWiggle").checked;
      for (const asset of project.assets) {
        if (asset.kind !== "pose") continue;
        asset.frames = on ? await makeWiggleFrames(asset.src) : undefined;
      }
      markDirty();
      renderStage();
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
        ($("btnStopRecord") as HTMLButtonElement).disabled = false;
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
      const item: SoundtrackItem = {
        id: uid("snd"),
        name: input("soundtrackName").value.trim() || `Voice ${project.soundtrack.length + 1}`,
        src,
        duration: buffer.duration,
        kind: "voice",
      };
      project.soundtrack.push(item);
      $("micStatus").textContent = "Mic idle";
      ($("micMeter") as HTMLElement).style.width = "0";
      ($("btnStopRecord") as HTMLButtonElement).disabled = true;
      markDirty();
      renderSoundtrack();
    });
    input("soundtrackUpload").addEventListener("change", async () => {
      const file = input("soundtrackUpload").files?.[0];
      if (!file) return;
      const src = await readFileAsDataUrl(file);
      const buffer = await decodeAudio(audioCtx, src);
      setAudioBuffer(src, buffer);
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
      if (!file) return;
      const src = await readFileAsDataUrl(file);
      const buffer = await decodeAudio(audioCtx, src);
      setAudioBuffer(src, buffer);
      const item: CustomSfx = { id: uid("sfx"), name: file.name, src, duration: buffer.duration };
      project.customSfx.push(item);
      markDirty();
      renderSfx();
    });
    input("photoUpload").addEventListener("change", async () => {
      const file = input("photoUpload").files?.[0];
      if (!file) return;
      const src = await readFileAsDataUrl(file);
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

  function bindChrome(): void {
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((el) => el.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
        tab.classList.add("active");
        document.querySelector(`.tab-panel[data-panel="${tab.dataset.tab}"]`)?.classList.add("active");
        if (tab.dataset.tab === "draw") openStudio();
      });
    });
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
      camera.zoom = clamp(camera.zoom + 0.15, 0.4, 4);
      recordCamera(camera);
    });
    $("camZoomOut").addEventListener("click", () => {
      cameraMode = true;
      $("btnCameraMode").classList.add("active");
      const camera = currentCamera();
      camera.zoom = clamp(camera.zoom - 0.15, 0.4, 4);
      recordCamera(camera);
    });
    $("camReset").addEventListener("click", () => {
      cameraMode = true;
      $("btnCameraMode").classList.add("active");
      recordCamera(defaultCamera());
    });
    $("btnEraseClip").addEventListener("click", eraseSelected);
    $("btnSplitClip").addEventListener("click", splitSelected);
    $("btnSliceClip").addEventListener("click", splitSelected);
    $("btnSample").addEventListener("click", () => setProject(createSampleProject()));
    $("welcomeSample").addEventListener("click", () => setProject(createSampleProject()));
    $("welcomeFresh").addEventListener("click", () => {
      $("welcome").classList.add("hidden");
      $("newModal").classList.remove("hidden");
    });
    $("btnNew").addEventListener("click", () => $("newModal").classList.remove("hidden"));
    $("cancelNew").addEventListener("click", () => $("newModal").classList.add("hidden"));
    $("createProject").addEventListener("click", () => {
      const aspect = (document.querySelector('input[name="aspect"]:checked') as HTMLInputElement).value as Aspect;
      setProject(createEmptyProject(input("newTitle").value, aspect));
      $("newModal").classList.add("hidden");
    });
    $("btnAddText").addEventListener("click", () => {
      const track = project.tracks.find((item) => item.kind === "text");
      if (!track) return;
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
      markDirty();
      renderAll();
    });
    $("placeAsset").addEventListener("click", placeSelectedAsset);
    $("placePhoto").addEventListener("click", placeSelectedAsset);
    input("timelineZoom").addEventListener("input", () => {
      pxPerSec = Number(input("timelineZoom").value);
      renderTimeline();
    });
    $("btnSaveJson").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
      downloadBlob(blob, `${project.title.replace(/[^\w\-]+/g, "_") || "project"}.json`);
    });
    input("importJson").addEventListener("change", async () => {
      const file = input("importJson").files?.[0];
      if (!file) return;
      const parsed = migrateProject(JSON.parse(await file.text()));
      if (!parsed) throw new Error("That backup file is not an Artistry Animate project.");
      setProject(parsed);
    });
    $("btnExport").addEventListener("click", async () => {
      pause();
      $("exportModal").classList.remove("hidden");
      try {
        await preloadAudio();
        const result = await exportProjectVideo(project, (value, label) => {
          ($("exportBar") as HTMLElement).style.width = `${Math.round(value * 100)}%`;
          $("exportLabel").textContent = label;
        });
        downloadBlob(result.blob, result.filename);
      } catch (error) {
        $("exportLabel").textContent = error instanceof Error ? error.message : "Export failed";
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
      }
      $("exportModal").classList.add("hidden");
    });
    window.addEventListener("keydown", (event) => {
      if (event.code === "Space" && !(event.target instanceof HTMLInputElement) && $("drawStudio").classList.contains("hidden")) {
        event.preventDefault();
        if (playing) {
          pause();
          renderAll();
        } else play();
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (event.target instanceof HTMLInputElement) return;
        eraseSelected();
      }
    });
    window.addEventListener("resize", () => renderStage());
  }

  async function boot(): Promise<void> {
    bindInspector();
    bindStage();
    bindTimeline();
    bindDraw();
    bindSoundtrack();
    bindChrome();
    const saved = migrateProject(await loadProject());
    if (saved) {
      setProject(saved);
      $("welcome").classList.add("hidden");
    } else {
      project = createSampleProject();
      preloadProject(project, () => renderAll());
      void preloadAudio().then(() => renderAll());
      renderAll();
    }
  }

  void boot();
}
