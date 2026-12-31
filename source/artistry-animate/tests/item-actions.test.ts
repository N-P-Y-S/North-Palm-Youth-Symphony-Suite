import { describe, expect, it } from "vitest";
import {
  contextMenuActions,
  duplicateAudioClip,
  duplicateVisualClip,
  itemMenuKind,
  replaceClipAudio,
  replaceClipImage,
} from "../src/item-actions";
import { makeClip, makeTrack } from "../src/project";
import type { Asset, Project, Track } from "../src/types";

function projectWith(tracks: Track[]): Project {
  return {
    version: 3,
    id: "items",
    title: "Items",
    fps: 24,
    aspect: "landscape",
    width: 1280,
    height: 720,
    assets: [],
    tracks,
    soundtrack: [],
    customSfx: [],
    talkSensitivity: 0.5,
    voiceover: null,
    updatedAt: 1,
    folderId: null,
  };
}

describe("item context menu", () => {
  it("lists the actions for each item kind", () => {
    expect(contextMenuActions("character").map((item) => item.label)).toEqual([
      "Edit in Drawing Studio",
      "Duplicate",
      "Delete",
    ]);
    expect(contextMenuActions("prop").map((item) => item.id)).toEqual(["edit", "duplicate", "delete"]);
    expect(contextMenuActions("photo").map((item) => item.id)).toEqual(["duplicate", "replace", "delete"]);
    expect(contextMenuActions("sticker").map((item) => item.id)).toEqual(["duplicate", "replace", "delete"]);
    expect(contextMenuActions("audio").map((item) => item.id)).toEqual(["duplicate", "replace", "add-volume", "reset-volume", "delete"]);
    expect(contextMenuActions("text").map((item) => item.label)).toEqual(["Edit", "Duplicate", "Delete"]);
  });

  it("classifies photos, stickers, characters, and sounds", () => {
    const photo: Asset = { id: "p", name: "Pic", kind: "photo", src: "data:," };
    const sticker: Asset = { id: "s", name: "Star", kind: "sticker", src: "data:," };
    const pose: Asset = { id: "c", name: "Hero", kind: "pose", src: "data:," };
    const propTrack = makeTrack("prop", 1);
    const charTrack = makeTrack("character", 1);
    const sfx = makeTrack("sfx", 1);
    expect(itemMenuKind(propTrack, makeClip({ name: "Pic", start: 0, duration: 1, assetId: "p" }), photo)).toBe("photo");
    expect(itemMenuKind(charTrack, makeClip({ name: "Star", start: 0, duration: 1, assetId: "s" }), sticker)).toBe("sticker");
    expect(itemMenuKind(charTrack, makeClip({ name: "Hero", start: 0, duration: 1, assetId: "c" }), pose)).toBe("character");
    expect(itemMenuKind(sfx, makeClip({ name: "Pop", start: 0, duration: 1 }))).toBe("audio");
  });

  it("duplicates a character with keyframes, run poses, and a stage offset", () => {
    const clip = makeClip({
      name: "Runner",
      start: 1,
      duration: 3,
      transform: { x: 100, y: 200, scale: 1, rotation: 0 },
      keyframes: [
        { t: 0, transform: { x: 100, y: 200, scale: 1, rotation: 0 }, interp: "smooth" },
        { t: 3, transform: { x: 400, y: 220, scale: 1.2, rotation: 8 }, interp: "smooth" },
      ],
      run: {
        enabled: true,
        speed: "jog",
        bounce: true,
        poses: [{ id: "pose-a", src: "data:pose" }],
        endTransform: { x: 400, y: 220, scale: 1.2, rotation: 8 },
      },
    });
    const copy = duplicateVisualClip(clip, 20);
    expect(copy.id).not.toBe(clip.id);
    expect(copy.start).toBe(1);
    expect(copy.duration).toBe(3);
    expect(copy.transform).toEqual({ x: 120, y: 220, scale: 1, rotation: 0 });
    expect(copy.keyframes[1]?.transform.x).toBe(420);
    expect(copy.run?.enabled).toBe(true);
    expect(copy.run?.poses[0]?.src).toBe("data:pose");
    expect(copy.run?.poses[0]?.id).not.toBe("pose-a");
    expect(copy.run?.endTransform?.x).toBe(420);
    expect(clip.transform.x).toBe(100);
  });

  it("places a sound copy right after the original, or on a free track", () => {
    const first = makeTrack("sfx", 1);
    const clip = makeClip({ name: "Pop", start: 0, duration: 1, audioSrc: "pop", audioDuration: 1 });
    first.clips.push(clip);
    const open = projectWith([first]);
    const placed = duplicateAudioClip(open, first, clip);
    expect(placed?.clip.start).toBe(1);
    expect(placed?.track.id).toBe(first.id);
    expect(placed?.clip.audioSrc).toBe("pop");

    const blocked = makeTrack("sfx", 1);
    const original = makeClip({ name: "Pop", start: 0, duration: 1, audioSrc: "pop" });
    blocked.clips.push(original, makeClip({ name: "Next", start: 1, duration: 1, audioSrc: "next" }));
    const second = makeTrack("sfx", 2);
    const crowded = projectWith([blocked, second]);
    const moved = duplicateAudioClip(crowded, blocked, original);
    expect(moved?.track.id).toBe(second.id);
    expect(moved?.clip.start).toBe(0);
  });

  it("does not duplicate a locked sound track", () => {
    const track = makeTrack("voice", 1);
    track.locked = true;
    const clip = makeClip({ name: "Voice", start: 0, duration: 2, audioSrc: "voice" });
    track.clips.push(clip);
    expect(duplicateAudioClip(projectWith([track]), track, clip)).toBeNull();
    expect(track.clips).toHaveLength(1);
  });

  it("replaces a picture without changing timing or keyframes", () => {
    const project = projectWith([]);
    const clip = makeClip({
      name: "Old",
      start: 1.5,
      duration: 2,
      assetId: "old",
      transform: { x: 40, y: 50, scale: 0.8, rotation: 12 },
      keyframes: [{ t: 0, transform: { x: 40, y: 50, scale: 0.8, rotation: 12 }, interp: "snap" }],
    });
    replaceClipImage(project, clip, "data:new", "New photo", "photo");
    expect(clip.start).toBe(1.5);
    expect(clip.duration).toBe(2);
    expect(clip.transform.rotation).toBe(12);
    expect(clip.keyframes[0]?.interp).toBe("snap");
    expect(clip.assetId).not.toBe("old");
    expect(project.assets[0]?.src).toBe("data:new");
  });

  it("replaces a sound and keeps its start time", () => {
    const clip = makeClip({
      name: "Old",
      start: 2.25,
      duration: 1,
      audioSrc: "old",
      audioDuration: 1,
      audioOffset: 0.2,
      sfxId: "old-id",
    });
    replaceClipAudio(clip, { name: "New", src: "new", duration: 0.7, sfxId: "new-id" });
    expect(clip.start).toBe(2.25);
    expect(clip.duration).toBe(0.7);
    expect(clip.audioOffset).toBe(0);
    expect(clip.audioSrc).toBe("new");
    expect(clip.sfxId).toBe("new-id");
  });
});
