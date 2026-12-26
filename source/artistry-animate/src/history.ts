import { cloneProject } from "./project";
import type { Project } from "./types";
import { HISTORY_LIMIT } from "./types";

export class HistoryStack {
  private past: Project[] = [];
  private future: Project[] = [];

  reset(): void {
    this.past = [];
    this.future = [];
  }

  push(project: Project): void {
    this.past.push(cloneProject(project));
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
  }

  undo(current: Project): Project | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(cloneProject(current));
    return previous;
  }

  redo(current: Project): Project | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(cloneProject(current));
    return next;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
