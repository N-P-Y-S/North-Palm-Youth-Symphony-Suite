import { STARTER_SFX, MicMeter, decodeAudio, drawWaveform, playSfx } from "./audio";
import { loadProject, saveProject } from "./db";
import { DrawingPad } from "./drawing";
import { exportProjectVideo } from "./export";
import { clamp, downloadBlob, formatTime, readFileAsDataUrl, uid } from "./ids";
import { createEmptyProject, createSampleProject, defaultTransform, makeClip } from "./project";
import {
  canvasPoint,
  clipTransformAt,
  findClip,
  hitTest,
  preloadProject,
  projectDuration,
  renderProject,
} from "./render";
import { makeWiggleFrames } from "./stick";
import type { Aspect, Asset, Clip, EasingName, Project, SfxId, Track } from "./types";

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
  const wave = $("waveCanvas") as HTMLCanvasElement;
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
  let voiceBuffer: AudioBuffer | null = null;
  const audioCtx = new AudioContext();
  const liveSources: AudioBufferSourceNode[] = [];
  const mic = new MicMeter();
  let recorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];

  const stageDrag = {
    mode: "" as "" | "move" | "resize" | "rotate",
    startX: 0,
    startY: 0,
    orig: { x: 0, y: 0, scale: 1, rotation: 0 },
  };

  const timelineDrag = {
    clipId: "" as string,
    mode: "" as "" | "move" | "start" | "end" | "scrub",
    startX: 0,
    origStart: 0,
    origDuration: 0,
  };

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

  function setProject(next: Project, hideWelcome = true): void {
    pause();
    project = next;
    time = 0;
    selectedClipId = null;
    selectedAssetId = project.assets[0]?.id ?? null;
    preloadProject(project);
    if (hideWelcome) $("welcome").classList.add("hidden");
    markDirty();
    void refreshVoice();
    renderAll();
  }

  async function refreshVoice(): Promise<void> {
    voiceBuffer = null;
    if (project.voiceover) {
      try {
        voiceBuffer = await decodeAudio(audioCtx, project.voiceover.src);
      } catch {
        voiceBuffer = null;
      }
    }
    drawWaveform(wave, voiceBuffer);
  }

  function currentSelection(): { track: Track; clip: Clip } | null {
    return selectedClipId ? findClip(project, selectedClipId) : null;
  }

  function renderLibrary(): void {
    const poseGrid = $("poseGrid");
    const propGrid = $("propGrid");
    const photoGrid = $("photoGrid");
    poseGrid.innerHTML = "";
    propGrid.innerHTML = "";
    photoGrid.innerHTML = "";
    for (const asset of project.assets) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `asset-card${asset.id === selectedAssetId ? " selected" : ""}`;
      card.dataset.testid = `asset-${asset.name}`;
      card.innerHTML = `<img alt="" src="${asset.src}" /><span>${asset.name}</span>`;
      card.addEventListener("click", () => {
        selectedAssetId = asset.id;
        renderLibrary();
      });
      if (asset.kind === "pose") poseGrid.append(card);
      else if (asset.kind === "photo") photoGrid.append(card);
      else propGrid.append(card);
    }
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
  }

  function addSfx(id: SfxId, name: string, audioSrc?: string): void {
    const track = project.tracks.find((item) => item.kind === "sfx");
    if (!track) return;
    const clip = makeClip({
      name,
      start: time,
      duration: 0.6,
      sfxId: id,
      audioSrc,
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
      duration: 1.2,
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
    const { track, clip } = hit;
    input("clipName").value = clip.name;
    input("clipStart").value = clip.start.toFixed(2);
    input("clipDuration").value = clip.duration.toFixed(2);
    $("textFields").hidden = track.kind !== "text";
    $("transformFields").hidden = track.kind === "camera" || track.kind === "sfx" || track.kind === "voice";
    $("cameraFields").hidden = track.kind !== "camera";
    $("cameraEndFields").hidden = track.kind !== "camera" || !clip.tween.enabled;
    $("tweenFields").hidden = !clip.tween.enabled;
    input("tweenToggle").checked = clip.tween.enabled;
    if (track.kind === "text") {
      input("clipText").value = clip.text ?? "";
      select("clipTextStyle").value = clip.textStyle ?? "comic";
    }
    input("clipX").value = String(Math.round(clip.transform.x));
    input("clipY").value = String(Math.round(clip.transform.y));
    input("clipScale").value = clip.transform.scale.toFixed(2);
    input("clipRotation").value = String(Math.round(clip.transform.rotation));
    input("endX").value = String(Math.round(clip.tween.end.x));
    input("endY").value = String(Math.round(clip.tween.end.y));
    input("endScale").value = clip.tween.end.scale.toFixed(2);
    input("endRotation").value = String(Math.round(clip.tween.end.rotation));
    select("tweenEase").value = clip.tween.easing;
    if (clip.camera) {
      input("camZoom").value = clip.camera.zoom.toFixed(2);
      input("camPanX").value = String(Math.round(clip.camera.panX));
      input("camPanY").value = String(Math.round(clip.camera.panY));
    }
    if (clip.cameraEnd) {
      input("camEndZoom").value = clip.cameraEnd.zoom.toFixed(2);
      input("camEndPanX").value = String(Math.round(clip.cameraEnd.panX));
      input("camEndPanY").value = String(Math.round(clip.cameraEnd.panY));
    }
  }

  function renderTimeline(): void {
    const tracks = project.tracks;
    const rowH = 28;
    const header = 24;
    const width = Math.max(900, 140 + duration() * pxPerSec + 80);
    const height = header + tracks.length * rowH + 8;
    timeline.width = width;
    timeline.height = height;
    const ctx = timeline.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#f7fafc";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#17324d";
    ctx.fillRect(0, 0, width, header);
    ctx.fillStyle = "#fff";
    ctx.font = "12px Segoe UI, sans-serif";
    for (let t = 0; t <= duration() + 0.01; t += 1) {
      const x = 140 + t * pxPerSec;
      ctx.fillText(`${t}s`, x + 4, 16);
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    tracks.forEach((track, index) => {
      const y = header + index * rowH;
      ctx.fillStyle = index % 2 ? "#eef3f8" : "#ffffff";
      ctx.fillRect(0, y, width, rowH);
      ctx.fillStyle = "#334155";
      ctx.fillText(track.name, 8, y + 18);
      for (const clip of track.clips) {
        const x = 140 + clip.start * pxPerSec;
        const w = Math.max(10, clip.duration * pxPerSec);
        ctx.fillStyle = clip.id === selectedClipId ? "#1f6feb" : track.kind === "sfx" ? "#2f9e62" : "#5b8def";
        ctx.beginPath();
        ctx.roundRect(x, y + 4, w, rowH - 8, 6);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.fillText(clip.name, x + 6, y + 18, w - 10);
      }
    });
    const playX = 140 + time * pxPerSec;
    ctx.strokeStyle = "#e23b3b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, height);
    ctx.stroke();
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
    renderProject(stage, project, time, selectedClipId);
    fitStage();
    $("timeLabel").textContent = formatTime(time);
  }

  function renderAll(): void {
    renderLibrary();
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
    if (voiceBuffer && project.voiceover) {
      const source = audioCtx.createBufferSource();
      source.buffer = voiceBuffer;
      source.connect(audioCtx.destination);
      source.start(0, Math.min(from, voiceBuffer.duration));
      liveSources.push(source);
    }
    for (const track of project.tracks.filter((item) => item.kind === "sfx")) {
      for (const clip of track.clips) {
        const when = clip.start - from;
        if (clip.start + clip.duration < from) continue;
        if (clip.sfxId && clip.sfxId !== "custom") {
          playSfx(audioCtx, clip.sfxId, audioCtx.currentTime + Math.max(0, when));
        } else if (clip.audioSrc) {
          const buffer = await decodeAudio(audioCtx, clip.audioSrc);
          const source = audioCtx.createBufferSource();
          source.buffer = buffer;
          source.connect(audioCtx.destination);
          const offset = when < 0 ? -when : 0;
          source.start(audioCtx.currentTime + Math.max(0, when), offset);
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
  }

  function pause(): void {
    playing = false;
    stopLiveAudio();
  }

  function timelineHit(event: PointerEvent): { clip: Clip | null; track: Track | null; edge: "" | "start" | "end" } {
    const rect = timeline.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * timeline.width;
    const y = ((event.clientY - rect.top) / rect.height) * timeline.height;
    if (y < 24) return { clip: null, track: null, edge: "" };
    const index = Math.floor((y - 24) / 28);
    const track = project.tracks[index] ?? null;
    if (!track) return { clip: null, track: null, edge: "" };
    for (const clip of [...track.clips].reverse()) {
      const cx = 140 + clip.start * pxPerSec;
      const cw = Math.max(10, clip.duration * pxPerSec);
      if (x >= cx && x <= cx + cw) {
        const edge = x - cx < 8 ? "start" : cx + cw - x < 8 ? "end" : "";
        return { clip, track, edge };
      }
    }
    return { clip: null, track, edge: "" };
  }

  function bindInspector(): void {
    const apply = () => {
      const hit = currentSelection();
      if (!hit) return;
      hit.clip.name = input("clipName").value;
      hit.clip.start = Math.max(0, Number(input("clipStart").value) || 0);
      hit.clip.duration = Math.max(1 / 24, Number(input("clipDuration").value) || 1 / 24);
      hit.clip.transform.x = Number(input("clipX").value) || 0;
      hit.clip.transform.y = Number(input("clipY").value) || 0;
      hit.clip.transform.scale = clamp(Number(input("clipScale").value) || 1, 0.1, 6);
      hit.clip.transform.rotation = Number(input("clipRotation").value) || 0;
      hit.clip.tween.enabled = input("tweenToggle").checked;
      hit.clip.tween.end.x = Number(input("endX").value) || 0;
      hit.clip.tween.end.y = Number(input("endY").value) || 0;
      hit.clip.tween.end.scale = clamp(Number(input("endScale").value) || 1, 0.1, 6);
      hit.clip.tween.end.rotation = Number(input("endRotation").value) || 0;
      hit.clip.tween.easing = select("tweenEase").value as EasingName;
      if (hit.track.kind === "text") {
        hit.clip.text = input("clipText").value;
        hit.clip.textStyle = select("clipTextStyle").value as Clip["textStyle"];
      }
      if (hit.track.kind === "camera") {
        hit.clip.camera = {
          zoom: Number(input("camZoom").value) || 1,
          panX: Number(input("camPanX").value) || 0,
          panY: Number(input("camPanY").value) || 0,
        };
        hit.clip.cameraEnd = {
          zoom: Number(input("camEndZoom").value) || 1,
          panX: Number(input("camEndPanX").value) || 0,
          panY: Number(input("camEndPanY").value) || 0,
        };
      }
      markDirty();
      renderAll();
    };
    [
      "clipName",
      "clipStart",
      "clipDuration",
      "clipX",
      "clipY",
      "clipScale",
      "clipRotation",
      "clipText",
      "clipTextStyle",
      "tweenToggle",
      "endX",
      "endY",
      "endScale",
      "endRotation",
      "tweenEase",
      "camZoom",
      "camPanX",
      "camPanY",
      "camEndZoom",
      "camEndPanX",
      "camEndPanY",
    ].forEach((id) => $(id).addEventListener("change", apply));

    $("setEndFromStage").addEventListener("click", () => {
      const hit = currentSelection();
      if (!hit) return;
      hit.clip.tween.end = { ...hit.clip.transform };
      if (hit.clip.camera) hit.clip.cameraEnd = { ...hit.clip.camera };
      markDirty();
      renderAll();
    });
    $("dupClip").addEventListener("click", () => {
      const hit = currentSelection();
      if (!hit) return;
      const copy = structuredClone(hit.clip);
      copy.id = uid("clip");
      copy.start += copy.duration;
      hit.track.clips.push(copy);
      selectedClipId = copy.id;
      markDirty();
      renderAll();
    });
    $("delClip").addEventListener("click", () => {
      const hit = currentSelection();
      if (!hit) return;
      hit.track.clips = hit.track.clips.filter((clip) => clip.id !== hit.clip.id);
      selectedClipId = null;
      markDirty();
      renderAll();
    });
  }

  function bindStage(): void {
    stage.addEventListener("pointerdown", (event) => {
      stage.setPointerCapture(event.pointerId);
      const point = canvasPoint(stage, event);
      const hit = hitTest(project, time, point.x, point.y);
      if (!hit) {
        selectedClipId = null;
        renderAll();
        return;
      }
      selectedClipId = hit.clip.id;
      const transform = clipTransformAt(hit.clip, time);
      stageDrag.orig = { ...transform };
      stageDrag.startX = point.x;
      stageDrag.startY = point.y;
      const dx = point.x - transform.x;
      const dy = point.y - transform.y;
      if (Math.hypot(dx - 70 * transform.scale, dy + 90 * transform.scale) < 18) stageDrag.mode = "resize";
      else if (Math.hypot(dx - 90 * transform.scale, dy) < 18) stageDrag.mode = "rotate";
      else stageDrag.mode = "move";
      renderAll();
    });
    stage.addEventListener("pointermove", (event) => {
      if (!stageDrag.mode) return;
      const hit = currentSelection();
      if (!hit) return;
      const point = canvasPoint(stage, event);
      if (stageDrag.mode === "move") {
        hit.clip.transform.x = stageDrag.orig.x + (point.x - stageDrag.startX);
        hit.clip.transform.y = stageDrag.orig.y + (point.y - stageDrag.startY);
      } else if (stageDrag.mode === "resize") {
        const dist = Math.hypot(point.x - hit.clip.transform.x, point.y - hit.clip.transform.y);
        hit.clip.transform.scale = clamp(dist / 120, 0.15, 5);
      } else {
        hit.clip.transform.rotation = (Math.atan2(point.y - hit.clip.transform.y, point.x - hit.clip.transform.x) * 180) / Math.PI;
      }
      markDirty();
      renderStage();
      renderInspector();
    });
    const end = () => {
      stageDrag.mode = "";
    };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
  }

  function bindTimeline(): void {
    timeline.addEventListener("pointerdown", (event) => {
      timeline.setPointerCapture(event.pointerId);
      const rect = timeline.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * timeline.width;
      const y = ((event.clientY - rect.top) / rect.height) * timeline.height;
      if (y < 24 || x < 140) {
        timelineDrag.mode = "scrub";
        time = clamp((x - 140) / pxPerSec, 0, duration());
        pause();
        renderAll();
        return;
      }
      const hit = timelineHit(event);
      if (hit.clip) {
        selectedClipId = hit.clip.id;
        timelineDrag.clipId = hit.clip.id;
        timelineDrag.mode = hit.edge || "move";
        timelineDrag.startX = event.clientX;
        timelineDrag.origStart = hit.clip.start;
        timelineDrag.origDuration = hit.clip.duration;
        renderAll();
        return;
      }
      time = clamp((x - 140) / pxPerSec, 0, duration());
      if (hit.track && selectedAssetId && (hit.track.kind === "character" || hit.track.kind === "prop")) {
        placeSelectedAsset();
      } else {
        renderAll();
      }
    });
    timeline.addEventListener("pointermove", (event) => {
      if (!timelineDrag.mode) return;
      if (timelineDrag.mode === "scrub") {
        const rect = timeline.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * timeline.width;
        time = clamp((x - 140) / pxPerSec, 0, duration());
        renderStage();
        renderTimeline();
        return;
      }
      const hit = selectedClipId ? findClip(project, selectedClipId) : null;
      if (!hit) return;
      const dx = (event.clientX - timelineDrag.startX) / pxPerSec;
      if (timelineDrag.mode === "move") hit.clip.start = Math.max(0, timelineDrag.origStart + dx);
      if (timelineDrag.mode === "start") {
        const next = clamp(timelineDrag.origStart + dx, 0, timelineDrag.origStart + timelineDrag.origDuration - 1 / 24);
        hit.clip.duration = timelineDrag.origDuration + (timelineDrag.origStart - next);
        hit.clip.start = next;
      }
      if (timelineDrag.mode === "end") {
        hit.clip.duration = Math.max(1 / 24, timelineDrag.origDuration + dx);
      }
      markDirty();
      renderTimeline();
      renderInspector();
      renderStage();
    });
    const end = () => {
      timelineDrag.mode = "";
    };
    timeline.addEventListener("pointerup", end);
    timeline.addEventListener("pointercancel", end);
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
    });
    $("toolEraser").addEventListener("click", () => {
      pad.setTool("eraser");
      $("toolEraser").classList.add("active");
      $("toolPen").classList.remove("active");
    });
    input("brushSize").addEventListener("input", () => {
      pad.size = Number(input("brushSize").value);
    });
    $("drawUndo").addEventListener("click", () => pad.undo());
    $("drawRedo").addEventListener("click", () => pad.redo());
    $("drawClear").addEventListener("click", () => pad.clear());
    input("onionToggle").addEventListener("change", () => {
      pad.setOnion(pad.lastSavedSrc, input("onionToggle").checked);
    });
    $("saveDrawing").addEventListener("click", async () => {
      const src = pad.toDataUrl();
      const kind = select("saveKind").value === "prop" ? "prop" : "pose";
      const name = input("saveName").value.trim() || (kind === "pose" ? "Custom Pose" : "Custom Prop");
      const asset: Asset = {
        id: uid("asset"),
        name,
        kind,
        src,
        frames: input("drawWiggle").checked ? await makeWiggleFrames(src) : undefined,
      };
      project.assets.push(asset);
      selectedAssetId = asset.id;
      pad.lastSavedSrc = src;
      pad.setOnion(src, input("onionToggle").checked);
      markDirty();
      renderLibrary();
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

  function bindVoice(): void {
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
      project.voiceover = { name: "Recorded voiceover", src, duration: buffer.duration };
      $("micStatus").textContent = "Mic idle";
      ($("micMeter") as HTMLElement).style.width = "0";
      ($("btnStopRecord") as HTMLButtonElement).disabled = true;
      markDirty();
      await refreshVoice();
    });
    input("voiceUpload").addEventListener("change", async () => {
      const file = input("voiceUpload").files?.[0];
      if (!file) return;
      const src = await readFileAsDataUrl(file);
      const buffer = await decodeAudio(audioCtx, src);
      project.voiceover = { name: file.name, src, duration: buffer.duration };
      markDirty();
      await refreshVoice();
    });
    input("sfxUpload").addEventListener("change", async () => {
      const file = input("sfxUpload").files?.[0];
      if (!file) return;
      const src = await readFileAsDataUrl(file);
      addSfx("custom", file.name, src);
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
  }

  function bindChrome(): void {
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((el) => el.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
        tab.classList.add("active");
        document.querySelector(`.tab-panel[data-panel="${tab.dataset.tab}"]`)?.classList.add("active");
      });
    });
    $("btnPlay").addEventListener("click", play);
    $("btnPause").addEventListener("click", () => {
      pause();
      renderAll();
    });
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
        duration: 1.4,
        text: "HELLO!",
        textStyle: "comic",
        transform: defaultTransform(project, { y: 140 }),
      });
      track.clips.push(clip);
      selectedClipId = clip.id;
      markDirty();
      renderAll();
    });
    $("btnAddCamera").addEventListener("click", () => {
      const track = project.tracks.find((item) => item.kind === "camera");
      if (!track) return;
      const clip = makeClip({
        name: "Camera move",
        start: time,
        duration: 1.2,
        camera: { zoom: 1, panX: 0, panY: 0 },
        cameraEnd: { zoom: 1.4, panX: 0, panY: 40 },
        transform: defaultTransform(project),
        tween: { enabled: true, easing: "smooth", end: defaultTransform(project) },
      });
      track.clips.push(clip);
      selectedClipId = clip.id;
      markDirty();
      renderAll();
    });
    $("placeAsset")?.addEventListener("click", placeSelectedAsset);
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
      const text = await file.text();
      const parsed = JSON.parse(text) as Project;
      if (parsed.version !== 1 || !parsed.tracks) throw new Error("That backup file is not an Artistry Animate project.");
      setProject(parsed);
    });
    $("btnExport").addEventListener("click", async () => {
      pause();
      $("exportModal").classList.remove("hidden");
      try {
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
      if (event.code === "Space" && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault();
        if (playing) pause();
        else play();
      }
      if (event.key === "Delete") $("delClip").click();
    });
    window.addEventListener("resize", () => renderStage());
  }

  async function boot(): Promise<void> {
    renderSfx();
    bindInspector();
    bindStage();
    bindTimeline();
    bindDraw();
    bindVoice();
    bindChrome();
    drawWaveform(wave, null);
    const saved = await loadProject();
    if (saved?.version === 1) {
      setProject(saved);
      $("welcome").classList.add("hidden");
    } else {
      project = createSampleProject();
      preloadProject(project);
      renderAll();
    }
  }

  void boot();
}
