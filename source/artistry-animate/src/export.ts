import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import aacEncode from "@audio/encode-aac";
import { decodeAudio } from "./audio";
import { librarySound, remapOldSfxId, soundFileUrl } from "./sound-library";
import { prepareProjectMedia } from "./sticker-media";
import { clipAudioGain, preloadProject, projectDuration, renderProject, setAudioBuffer } from "./render";
import type { Project, SfxId, Track } from "./types";

const MP4_RECORDER_TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a",
  "video/mp4",
];

export interface VideoExportResult {
  blob: Blob;
  filename: string;
  notice?: string;
}

function recorderMp4Type(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return MP4_RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

async function webCodecsH264Supported(project: Project): Promise<boolean> {
  if (typeof VideoEncoder === "undefined") return false;
  try {
    const support = await VideoEncoder.isConfigSupported({
      codec: "avc1.42001f",
      width: project.width,
      height: project.height,
      bitrate: 6_000_000,
      framerate: project.fps,
    });
    return Boolean(support.supported);
  } catch {
    return false;
  }
}

async function nativeAacSupported(): Promise<boolean> {
  if (typeof AudioEncoder === "undefined") return false;
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: "mp4a.40.2",
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128000,
    });
    return Boolean(support.supported);
  } catch {
    return false;
  }
}

function webmType(): string {
  const types = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return types.find((type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) ?? "video/webm";
}

async function scheduleClipAudio(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  track: Track,
  clip: Track["clips"][number],
  scheduled: AudioBufferSourceNode[],
  realtime: boolean,
): Promise<void> {
  if (!clip.audioSrc) return;
  const buffer = await decodeAudio(audioCtx as AudioContext, clip.audioSrc);
  setAudioBuffer(clip.audioSrc, buffer);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  const gain = audioCtx.createGain();
  source.connect(gain).connect(destination);
  const startAt = (realtime ? (audioCtx as AudioContext).currentTime : 0) + Math.max(0, clip.start);
  source.start(startAt, clip.audioOffset ?? 0, Math.max(0.02, clip.duration));
  const steps = Math.max(4, Math.ceil(clip.duration * 24));
  for (let i = 0; i <= steps; i += 1) {
    const local = (i / steps) * clip.duration;
    const value = clipAudioGain(track, clip, clip.start + local);
    gain.gain.setValueAtTime(value, startAt + local);
  }
  scheduled.push(source);
}

async function mixProjectAudio(project: Project, duration: number): Promise<AudioBuffer> {
  const sampleRate = 48000;
  const offline = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * sampleRate)), sampleRate);
  const scheduled: AudioBufferSourceNode[] = [];
  for (const track of project.tracks.filter((item) => item.kind === "voice" || item.kind === "sfx")) {
    for (const clip of track.clips) {
      const src = clip.audioSrc || libraryAudioSrc(clip.sfxId);
      if (!src) continue;
      try {
        await scheduleClipAudio(offline, offline.destination, track, { ...clip, audioSrc: src }, scheduled, false);
      } catch {
        /* A missing sound should not stop the video export. */
      }
    }
  }
  return offline.startRendering();
}

function safeRender(canvas: HTMLCanvasElement, project: Project, time: number): void {
  try {
    renderProject(canvas, project, time, null, false);
  } catch {
    /* Keep the export going even if one frame throws. */
  }
}

async function prepareExport(project: Project): Promise<void> {
  await prepareProjectMedia(project);
  await new Promise<void>((resolve) => preloadProject(project, () => resolve()));
}

export async function exportProjectFrame(
  project: Project,
  time: number,
  kind: "jpeg" | "png",
): Promise<{ blob: Blob; filename: string }> {
  await prepareExport(project);
  const canvas = document.createElement("canvas");
  canvas.width = project.width;
  canvas.height = project.height;
  safeRender(canvas, project, time);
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
): Promise<VideoExportResult> {
  const duration = Math.max(projectDuration(project), 1 / 24);
  onProgress(0, "Preparing pictures and sounds…");
  await prepareExport(project);
  const safe = project.title.replace(/[^\w\-]+/g, "_") || "artistry-animate";

  if (await webCodecsH264Supported(project)) {
    try {
      const blob = await exportWithWebCodecs(project, duration, onProgress);
      return { blob, filename: `${safe}.mp4` };
    } catch {
      /* Fall through to the recorder if WebCodecs cannot finish the MP4. */
    }
  }

  const recorderType = recorderMp4Type();
  if (recorderType) {
    const blob = await exportWithRecorder(project, duration, recorderType, onProgress);
    return {
      blob,
      filename: `${safe}.mp4`,
      notice: "Keep this tab open while exporting.",
    };
  }

  const blob = await exportWithRecorder(project, duration, webmType(), onProgress);
  return {
    blob,
    filename: `${safe}.webm`,
    notice: "Keep this tab open while exporting. This browser could not make an MP4, so the video was saved as a WebM file.",
  };
}

async function exportWithRecorder(
  project: Project,
  duration: number,
  mimeType: string,
  onProgress: (value: number, label: string) => void,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = project.width;
  canvas.height = project.height;
  const audioCtx = new AudioContext();
  const mix = audioCtx.createMediaStreamDestination();
  const scheduled: AudioBufferSourceNode[] = [];

  for (const track of project.tracks.filter((item) => item.kind === "voice" || item.kind === "sfx")) {
    for (const clip of track.clips) {
      const src = clip.audioSrc || libraryAudioSrc(clip.sfxId);
      if (!src) continue;
      try {
        await scheduleClipAudio(audioCtx, mix, track, { ...clip, audioSrc: src }, scheduled, true);
      } catch {
        /* Keep exporting if one sound cannot be decoded. */
      }
    }
  }

  const canvasStream = canvas.captureStream(0);
  const videoTrack = canvasStream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
  const mixed = new MediaStream([...canvasStream.getVideoTracks(), ...mix.stream.getAudioTracks()]);
  const recorder = new MediaRecorder(mixed, mimeType ? { mimeType } : undefined);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const type = mimeType.includes("mp4") ? "video/mp4" : recorder.mimeType || "video/webm";
      resolve(new Blob(chunks, { type }));
    };
    recorder.onerror = () => reject(new Error("Video export failed"));
  });

  safeRender(canvas, project, 0);
  videoTrack?.requestFrame();
  recorder.start(100);
  onProgress(0, "Keep this tab open while exporting. Rendering 0%");
  const started = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - started) / 1000;
      const time = Math.min(duration, elapsed);
      safeRender(canvas, project, time);
      videoTrack?.requestFrame();
      onProgress(time / duration, `Keep this tab open while exporting. Rendering ${Math.round((time / duration) * 100)}%`);
      if (elapsed >= duration + 0.15) {
        resolve();
        return;
      }
      scheduleRecorderTick(tick, project.fps);
    };
    scheduleRecorderTick(tick, project.fps);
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
  return blob;
}

async function exportWithWebCodecs(
  project: Project,
  duration: number,
  onProgress: (value: number, label: string) => void,
): Promise<Blob> {
  if (typeof VideoEncoder === "undefined") throw new Error("WebCodecs video is unavailable");
  const videoSupport = await VideoEncoder.isConfigSupported({
    codec: "avc1.42001f",
    width: project.width,
    height: project.height,
    bitrate: 6_000_000,
    framerate: project.fps,
  });
  if (!videoSupport.supported) throw new Error("H.264 encoding is unavailable");

  const canvas = document.createElement("canvas");
  canvas.width = project.width;
  canvas.height = project.height;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width: project.width, height: project.height, frameRate: project.fps },
    audio: { codec: "aac", numberOfChannels: 2, sampleRate: 48000 },
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (error) => {
      throw error;
    },
  });
  videoEncoder.configure({
    codec: "avc1.42001f",
    width: project.width,
    height: project.height,
    bitrate: 6_000_000,
    framerate: project.fps,
  });

  const frameCount = Math.max(1, Math.round(duration * project.fps));
  const frameDuration = 1_000_000 / project.fps;
  for (let index = 0; index < frameCount; index += 1) {
    const time = Math.min(duration, index / project.fps);
    safeRender(canvas, project, time);
    const frame = new VideoFrame(canvas, { timestamp: Math.round(index * frameDuration), duration: Math.round(frameDuration) });
    videoEncoder.encode(frame, { keyFrame: index % (project.fps * 2) === 0 });
    frame.close();
    onProgress((index + 1) / frameCount, `Rendering ${Math.round(((index + 1) / frameCount) * 100)}%`);
    if (index % 8 === 0) await videoEncoder.flush();
  }
  await videoEncoder.flush();
  videoEncoder.close();

  onProgress(1, "Encoding sound…");
  const mixed = await mixProjectAudio(project, duration);
  await encodeAacIntoMuxer(muxer, mixed);
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: "video/mp4" });
}

async function encodeAacIntoMuxer(muxer: Muxer<ArrayBufferTarget>, buffer: AudioBuffer): Promise<void> {
  const sampleRate = 48000;
  const channels = 2;
  const native = await nativeAacSupported();

  if (native) {
    const encoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (error) => {
        throw error;
      },
    });
    encoder.configure({ codec: "mp4a.40.2", sampleRate, numberOfChannels: channels, bitrate: 128000 });
    const frame = 1024;
    const left = buffer.getChannelData(0);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
    for (let offset = 0; offset < buffer.length; offset += frame) {
      const count = Math.min(frame, buffer.length - offset);
      const planar = new Float32Array(count * 2);
      planar.set(left.subarray(offset, offset + count), 0);
      planar.set(right.subarray(offset, offset + count), count);
      const data = new AudioData({
        format: "f32-planar",
        sampleRate,
        numberOfFrames: count,
        numberOfChannels: 2,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      encoder.encode(data);
      data.close();
    }
    await encoder.flush();
    encoder.close();
    return;
  }

  const encoder = await aacEncode({ sampleRate, channels, bitrate: 128 });
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const chunkSize = 1024 * 8;
  const frames: Uint8Array[] = [];
  for (let offset = 0; offset < buffer.length; offset += chunkSize) {
    const count = Math.min(chunkSize, buffer.length - offset);
    const encoded = await encoder.encode([left.subarray(offset, offset + count), right.subarray(offset, offset + count)]);
    frames.push(...splitAdtsFrames(encoded));
  }
  frames.push(...splitAdtsFrames(await encoder.flush()));
  encoder.free();
  const config = aacLcConfig(sampleRate, channels);
  const frameDuration = Math.round((1024 / sampleRate) * 1_000_000);
  frames.forEach((frame, index) => {
    muxer.addAudioChunkRaw(frame, "key", index * frameDuration, frameDuration, {
      decoderConfig: {
        codec: "mp4a.40.2",
        sampleRate,
        numberOfChannels: channels,
        description: config,
      },
    });
  });
}

export function splitAdtsFrames(bytes: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  let offset = 0;
  while (offset + 7 <= bytes.length) {
    if (bytes[offset] !== 0xff || (bytes[offset + 1]! & 0xf0) !== 0xf0) break;
    const length = ((bytes[offset + 3]! & 0x03) << 11) | (bytes[offset + 4]! << 3) | (bytes[offset + 5]! >> 5);
    if (length < 7 || offset + length > bytes.length) break;
    const header = (bytes[offset + 1]! & 0x01) === 1 ? 7 : 9;
    frames.push(bytes.subarray(offset + header, offset + length));
    offset += length;
  }
  return frames;
}

export function aacLcConfig(sampleRate: number, channels: number): Uint8Array {
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const index = Math.max(0, rates.indexOf(sampleRate));
  const bits = (2 << 11) | (index << 7) | (channels << 3);
  return new Uint8Array([(bits >> 8) & 0xff, bits & 0xff]);
}

function scheduleRecorderTick(tick: () => void, fps: number): void {
  const delay = Math.max(8, Math.round(1000 / Math.max(1, fps)));
  if (document.hidden) {
    recorderTimer(delay, tick);
    return;
  }
  requestAnimationFrame(() => tick());
}

function recorderTimer(delay: number, tick: () => void): void {
  const workerSource = "onmessage=(event)=>{setTimeout(()=>postMessage(0), event.data);}";
  try {
    const worker = new Worker(URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" })));
    worker.onmessage = () => {
      worker.terminate();
      tick();
    };
    worker.postMessage(delay);
  } catch {
    window.setTimeout(tick, delay);
  }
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
