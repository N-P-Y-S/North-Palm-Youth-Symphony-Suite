import { decodeAudio } from "./audio";
import { librarySound, remapOldSfxId, soundFileUrl } from "./sound-library";
import { clipAudioGain, projectDuration, renderProject, setAudioBuffer } from "./render";
import type { Project, SfxId, Track } from "./types";

function pickMime(): string {
  const types = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

async function scheduleClipAudio(
  audioCtx: AudioContext,
  mix: MediaStreamAudioDestinationNode,
  track: Track,
  clip: Track["clips"][number],
  scheduled: AudioBufferSourceNode[],
): Promise<void> {
  if (!clip.audioSrc) return;
  const buffer = await decodeAudio(audioCtx, clip.audioSrc);
  setAudioBuffer(clip.audioSrc, buffer);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  const gain = audioCtx.createGain();
  source.connect(gain).connect(mix);
  const startAt = audioCtx.currentTime + Math.max(0, clip.start);
  source.start(startAt, clip.audioOffset ?? 0, Math.max(0.02, clip.duration));
  const steps = Math.max(4, Math.ceil(clip.duration * 24));
  for (let i = 0; i <= steps; i += 1) {
    const local = (i / steps) * clip.duration;
    const value = clipAudioGain(track, clip, clip.start + local);
    gain.gain.setValueAtTime(value, startAt + local);
  }
  scheduled.push(source);
}

export async function exportProjectFrame(
  project: Project,
  time: number,
  kind: "jpeg" | "png",
): Promise<{ blob: Blob; filename: string }> {
  const canvas = document.createElement("canvas");
  canvas.width = project.width;
  canvas.height = project.height;
  renderProject(canvas, project, time, null, false);
  const mime = kind === "jpeg" ? "image/jpeg" : "image/png";
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("Frame export failed"))), mime, 0.92);
  });
  const safe = project.title.replace(/[^\w\-]+/g, "_") || "artistry-animate";
  return { blob, filename: `${safe}-frame.${kind === "jpeg" ? "jpg" : "png"}` };
}

export async function exportProjectVideo(
  project: Project,
  onProgress: (value: number, label: string) => void,
): Promise<{ blob: Blob; filename: string }> {
  const duration = Math.max(projectDuration(project), 1 / 24);
  const canvas = document.createElement("canvas");
  canvas.width = project.width;
  canvas.height = project.height;
  const audioCtx = new AudioContext();
  const mix = audioCtx.createMediaStreamDestination();
  const scheduled: AudioBufferSourceNode[] = [];

  for (const track of project.tracks.filter((item) => item.kind === "voice" || item.kind === "sfx")) {
    for (const clip of track.clips) {
      const src = clip.audioSrc || libraryAudioSrc(clip.sfxId);
      if (src) {
        await scheduleClipAudio(audioCtx, mix, track, { ...clip, audioSrc: src }, scheduled);
      }
    }
  }

  const canvasStream = canvas.captureStream(project.fps);
  const mixed = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...mix.stream.getAudioTracks(),
  ]);
  const mimeType = pickMime();
  const recorder = new MediaRecorder(mixed, mimeType ? { mimeType } : undefined);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const type = recorder.mimeType || "video/webm";
      resolve(new Blob(chunks, { type }));
    };
    recorder.onerror = () => reject(new Error("Video export failed"));
  });

  renderProject(canvas, project, 0);
  recorder.start(100);
  const started = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - started) / 1000;
      const time = Math.min(duration, elapsed);
      renderProject(canvas, project, time);
      onProgress(time / duration, `Rendering ${Math.round((time / duration) * 100)}%`);
      if (elapsed >= duration + 0.15) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  recorder.stop();
  scheduled.forEach((node) => {
    try {
      node.stop();
    } catch {
      /* already stopped */
    }
  });
  const blob = await done;
  await audioCtx.close();
  const ext = blob.type.includes("mp4") ? "mp4" : "webm";
  const safe = project.title.replace(/[^\w\-]+/g, "_") || "artistry-animate";
  return { blob, filename: `${safe}.${ext}` };
}

function libraryAudioSrc(id: SfxId | undefined): string | undefined {
  const mapped = remapOldSfxId(id);
  const sound = mapped ? librarySound(mapped) : undefined;
  return sound ? soundFileUrl(sound.file) : undefined;
}

export function sfxLabel(id: SfxId | undefined): string {
  if (!id || id === "custom") return "Custom sound";
  return librarySound(id)?.name ?? id;
}
