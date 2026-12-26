import { clamp } from "./ids";

export interface ScrollSliderHandle {
  sync: () => void;
}

const handles: ScrollSliderHandle[] = [];

export function syncAllScrollSliders(): void {
  for (const handle of handles) handle.sync();
}

export function attachScrollSlider(scroller: HTMLElement, testid: string): ScrollSliderHandle {
  const existing = scroller.parentElement?.classList.contains("scroll-host")
    ? scroller.parentElement
    : null;
  const host = existing ?? document.createElement("div");
  if (!existing) {
    host.className = "scroll-host";
    scroller.parentElement?.insertBefore(host, scroller);
    host.append(scroller);
  }
  scroller.classList.add("scroll-host-pane");

  let slider = host.querySelector<HTMLElement>(":scope > .panel-scroll");
  let thumb = slider?.querySelector<HTMLElement>(".panel-scroll-thumb") ?? null;
  if (!slider || !thumb) {
    slider = document.createElement("div");
    slider.className = "panel-scroll hidden";
    slider.dataset.testid = testid;
    slider.setAttribute("aria-label", "Scroll");
    thumb = document.createElement("div");
    thumb.className = "panel-scroll-thumb";
    thumb.dataset.testid = `${testid}-thumb`;
    slider.append(thumb);
    host.append(slider);
  } else {
    slider.dataset.testid = testid;
    thumb.dataset.testid = `${testid}-thumb`;
  }

  const sync = () => {
    const overflow = scroller.scrollHeight > scroller.clientHeight + 2;
    host.classList.toggle("no-overflow", !overflow);
    slider!.classList.toggle("hidden", !overflow);
    if (!overflow) return;
    const trackH = slider!.clientHeight;
    const thumbH = Math.max(44, (scroller.clientHeight / scroller.scrollHeight) * trackH);
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const maxTop = Math.max(0, trackH - thumbH);
    const top = maxScroll > 0 ? (scroller.scrollTop / maxScroll) * maxTop : 0;
    thumb!.style.height = `${thumbH}px`;
    thumb!.style.transform = `translateY(${top}px)`;
  };

  const scrollFromPointer = (clientY: number) => {
    const rect = slider!.getBoundingClientRect();
    const thumbH = thumb!.getBoundingClientRect().height;
    const maxTop = Math.max(1, rect.height - thumbH);
    const top = clamp(clientY - rect.top - thumbH / 2, 0, maxTop);
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = (top / maxTop) * maxScroll;
    sync();
  };

  slider.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    slider!.setPointerCapture(event.pointerId);
    scrollFromPointer(event.clientY);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      ev.preventDefault();
      scrollFromPointer(ev.clientY);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      slider!.removeEventListener("pointermove", move);
      slider!.removeEventListener("pointerup", up);
      slider!.removeEventListener("pointercancel", up);
    };
    slider!.addEventListener("pointermove", move, { passive: false });
    slider!.addEventListener("pointerup", up);
    slider!.addEventListener("pointercancel", up);
  });

  scroller.addEventListener("scroll", () => sync(), { passive: true });
  const observer = new ResizeObserver(() => sync());
  observer.observe(scroller);
  observer.observe(host);
  const mutations = new MutationObserver(() => sync());
  mutations.observe(scroller, { childList: true, subtree: true, characterData: true });
  window.addEventListener("resize", () => sync());
  sync();

  const handle = { sync };
  handles.push(handle);
  return handle;
}
