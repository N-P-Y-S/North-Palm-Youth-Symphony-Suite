import { publicUrl } from "./publicUrl";

const CLICK_SRC = publicUrl("sounds/ref-match-typewriter-a-faithful.mp3");
const SAVE_SRC = publicUrl("sounds/save-option-1-classic-8bit-clean.mp3");

let clickAudio: HTMLAudioElement | null = null;
let saveAudio: HTMLAudioElement | null = null;
let soundOn = true;

function ensure() {
  if (!clickAudio) {
    clickAudio = new Audio(CLICK_SRC);
    clickAudio.preload = "auto";
  }
  if (!saveAudio) {
    saveAudio = new Audio(SAVE_SRC);
    saveAudio.preload = "auto";
  }
}

export function setSoundEnabled(on: boolean) {
  soundOn = on;
}

export function preloadSounds() {
  ensure();
}

function play(el: HTMLAudioElement | null) {
  if (!soundOn || !el) return;
  try {
    el.pause();
    el.currentTime = 0;
    void el.play().catch(() => {
      /* ignore autoplay blocks */
    });
  } catch {
    /* ignore */
  }
}

export function playClick() {
  ensure();
  play(clickAudio);
}

export function playSave() {
  ensure();
  play(saveAudio);
}
