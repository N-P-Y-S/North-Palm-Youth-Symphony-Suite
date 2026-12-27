import type { Project, Track } from "./types";

export const TALKS_WITH_ALL = "all";
export const TALKS_WITH_NONE = "none";

export function talksWithOf(track: Track): string {
  const value = track.talksWith;
  if (value === TALKS_WITH_NONE) return TALKS_WITH_NONE;
  if (!value || value === TALKS_WITH_ALL) return TALKS_WITH_ALL;
  return value;
}

export function voiceTrackLabel(track: Track, index: number): string {
  const name = track.name.trim();
  return name || `Soundtrack ${index}`;
}

export function normalizeTalksWith(project: Project): void {
  const voiceIds = new Set(project.tracks.filter((track) => track.kind === "voice").map((track) => track.id));
  for (const track of project.tracks) {
    if (track.kind !== "character") {
      delete track.talksWith;
      continue;
    }
    const current = talksWithOf(track);
    if (current === TALKS_WITH_ALL || current === TALKS_WITH_NONE || voiceIds.has(current)) {
      track.talksWith = current;
    } else {
      track.talksWith = TALKS_WITH_ALL;
    }
  }
}

export function fallbackTalksWithAfterVoiceDelete(project: Project, deletedTrackId: string): void {
  for (const track of project.tracks) {
    if (track.kind === "character" && track.talksWith === deletedTrackId) {
      track.talksWith = TALKS_WITH_ALL;
    }
  }
}

export function voiceTracksForLipSync(project: Project, characterTrack?: Track | null): Track[] {
  const voices = project.tracks.filter((track) => track.kind === "voice");
  if (!characterTrack || characterTrack.kind !== "character") return voices;
  const choice = talksWithOf(characterTrack);
  if (choice === TALKS_WITH_NONE) return [];
  if (choice === TALKS_WITH_ALL) return voices;
  return voices.filter((track) => track.id === choice);
}

export function charactersTalkingWith(project: Project, voiceTrackId: string): string[] {
  const names: string[] = [];
  for (const track of project.tracks) {
    if (track.kind !== "character") continue;
    const choice = talksWithOf(track);
    if (choice === TALKS_WITH_NONE) continue;
    if (choice === TALKS_WITH_ALL || choice === voiceTrackId) {
      names.push(track.name.trim() || "Character");
    }
  }
  return names;
}
