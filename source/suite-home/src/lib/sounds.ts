import { publicUrl } from "./publicUrl";

const CLICK_SRC = publicUrl("sounds/ref-match-typewriter-a-faithful.mp3");

let clickAudio: HTMLAudioElement | null = null;
let soundOn = true;

function ensure() {
  if (!clickAudio) {
    clickAudio = new Audio(CLICK_SRC);
    clickAudio.preload = "auto";
  }
}

export function setSoundEnabled(on: boolean) {
  soundOn = on;
}

export function preloadSounds() {
  ensure();
}

export function playClick() {
  ensure();
  if (!soundOn || !clickAudio) return;
  try {
    clickAudio.pause();
    clickAudio.currentTime = 0;
    void clickAudio.play().catch(() => {
      /* ignore autoplay blocks */
    });
  } catch {
    /* ignore */
  }
}
