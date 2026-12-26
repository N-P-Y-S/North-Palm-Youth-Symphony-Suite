import {
  ensureCloudToken,
  fetchCloudUser,
  isCloudConfigured,
  isCloudPreview,
  rememberSignedIn,
  requestCloudToken,
  signOutCloud,
  wasSignedInThisSession,
  type CloudUser,
} from "./cloud-auth";
import { CLOUD_AUTOSAVE_MS } from "./cloud-config";
import { formatCloudTime, getDeviceName } from "./cloud-device";
import { DriveClient } from "./cloud-drive";
import { CloudSync, type CloudConflict, type CloudProjectSummary } from "./cloud-sync";
import { loadCloudQueue, loadProjectById, saveCloudQueue, saveProject } from "./db";
import { duplicateProject } from "./project";
import type { Project } from "./types";

export type CloudStatus = "hidden" | "saved" | "saving" | "offline" | "setup" | "signed-out";

export interface CloudHost {
  getProject: () => Project;
  applyProject: (project: Project) => void;
  saveLocal: () => Promise<void>;
  toast: (message: string) => void;
  showHome: () => void;
  openProject: (project: Project) => void;
  makeThumbnail: (project: Project) => Promise<Uint8Array | null>;
  isEditor: () => boolean;
}

const PREVIEW_USER: CloudUser = {
  email: "artist@example.com",
  name: "Artistry Artist",
  picture: "",
};

const PREVIEW_PROJECTS: CloudProjectSummary[] = [
  {
    folderId: "preview-1",
    projectId: "preview-project-1",
    title: "Bedtime Dragon",
    updatedAt: Date.now() - 1000 * 60 * 18,
    deviceName: "Tablet",
    modifiedTime: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
  },
  {
    folderId: "preview-2",
    projectId: "preview-project-2",
    title: "Park Picnic Song",
    updatedAt: Date.now() - 1000 * 60 * 60 * 5,
    deviceName: "Computer",
    modifiedTime: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
  },
];

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}

export class CloudUi {
  private readonly host: CloudHost;
  private user: CloudUser | null = null;
  private sync: CloudSync | null = null;
  private autosaveTimer = 0;
  private status: CloudStatus = "hidden";
  private pendingConflict: { conflict: CloudConflict; project: Project; thumbnail: Uint8Array | null } | null = null;
  private preview = false;

  constructor(host: CloudHost) {
    this.host = host;
  }

  async init(): Promise<void> {
    this.preview = isCloudPreview();
    this.bind();
    this.paintAccount();
    this.setStatus(isCloudConfigured() || this.preview ? "signed-out" : "setup");
    window.addEventListener("online", () => void this.flushQueue());
    window.addEventListener("offline", () => {
      if (this.user) this.setStatus("offline");
    });
    window.addEventListener("pagehide", () => {
      if (this.host.isEditor()) void this.saveToCloud({ quiet: true });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && this.host.isEditor()) void this.saveToCloud({ quiet: true });
    });
    if (this.preview) {
      this.user = PREVIEW_USER;
      this.paintAccount();
      this.setStatus("saved");
      return;
    }
    if (!isCloudConfigured()) return;
    if (wasSignedInThisSession()) {
      try {
        const token = await requestCloudToken("");
        await this.afterSignIn(token);
      } catch {
        rememberSignedIn(false);
      }
    }
  }

  scheduleAutosave(): void {
    if (!this.user || this.preview) return;
    window.clearTimeout(this.autosaveTimer);
    this.autosaveTimer = window.setTimeout(() => {
      void this.saveToCloud({ quiet: true });
    }, CLOUD_AUTOSAVE_MS);
  }

  async leaveEditor(): Promise<void> {
    window.clearTimeout(this.autosaveTimer);
    if (this.user && !this.preview) await this.saveToCloud({ quiet: true });
  }

  async renderHome(): Promise<void> {
    this.paintAccount();
    const grid = $("cloudProjectGrid");
    const hint = $("cloudHomeHint");
    grid.innerHTML = "";
    if (!isCloudConfigured() && !this.preview) {
      hint.textContent = "Cloud save is being set up";
      return;
    }
    if (!this.user) {
      hint.textContent = "Sign in with Google to see projects saved in Drive.";
      return;
    }
    hint.textContent = "Tap a project to keep working on this device.";
    const projects = this.preview ? PREVIEW_PROJECTS : await this.listSafe();
    if (projects.length === 0) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "No cloud projects yet. Open a project and tap Save to Cloud.";
      grid.append(empty);
      return;
    }
    for (const summary of projects) {
      grid.append(this.cloudCard(summary));
    }
  }

  decorateLocalCard(row: HTMLElement, projectId: string): void {
    if (!this.user || this.preview) return;
    const upload = document.createElement("button");
    upload.type = "button";
    upload.textContent = "Upload to Drive";
    upload.dataset.testid = "upload-to-drive";
    upload.addEventListener("click", (event) => {
      event.stopPropagation();
      void this.uploadLocal(projectId);
    });
    row.append(upload);
  }

  async renameIfNeeded(project: Project): Promise<void> {
    if (!this.sync || !project.driveFolderId) return;
    try {
      await this.sync.renameProjectFolder(project);
    } catch {
      /* keep local rename even if Drive is offline */
    }
  }

  private bind(): void {
    $("homeSignIn").addEventListener("click", () => void this.signIn());
    $("homeSignOut").addEventListener("click", () => this.signOut());
    $("menuCloudSave").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      void this.saveToCloud({ quiet: false });
    });
    $("menuCloudOpen").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      void this.host.saveLocal().then(() => this.host.showHome());
    });
    $("menuCloudSync").addEventListener("click", () => {
      $("fileMenu").classList.add("hidden");
      void this.saveToCloud({ quiet: false });
    });
    $("conflictOpenNewer").addEventListener("click", () => void this.resolveConflict("open"));
    $("conflictKeepCopy").addEventListener("click", () => void this.resolveConflict("copy"));
    $("conflictCancel").addEventListener("click", () => $("conflictModal").classList.add("hidden"));
  }

  private paintAccount(): void {
    const setup = $("cloudSetupNote");
    const signedOut = $("homeCloudSignedOut");
    const signedIn = $("homeCloudSignedIn");
    if (!isCloudConfigured() && !this.preview) {
      setup.classList.remove("hidden");
      signedOut.classList.add("hidden");
      signedIn.classList.add("hidden");
      setup.textContent = "Cloud save is being set up";
      return;
    }
    setup.classList.add("hidden");
    if (this.user) {
      signedOut.classList.add("hidden");
      signedIn.classList.remove("hidden");
      $("homeCloudEmail").textContent = this.user.email;
      const avatar = $("homeCloudAvatar") as HTMLImageElement;
      if (this.user.picture) {
        avatar.src = this.user.picture;
        avatar.classList.remove("hidden");
      } else {
        avatar.removeAttribute("src");
        avatar.classList.add("hidden");
      }
    } else {
      signedIn.classList.add("hidden");
      signedOut.classList.remove("hidden");
    }
  }

  private setStatus(status: CloudStatus): void {
    this.status = status;
    const chip = document.getElementById("cloudStatus");
    if (!chip) return;
    if (status === "hidden" || status === "signed-out") {
      chip.classList.add("hidden");
      return;
    }
    chip.classList.remove("hidden");
    chip.dataset.state = status;
    chip.textContent =
      status === "saved"
        ? "Saved to Drive"
        : status === "saving"
          ? "Saving..."
          : status === "offline"
            ? "Offline, will sync"
            : status === "setup"
              ? "Cloud save is being set up"
              : "";
  }

  private async signIn(): Promise<void> {
    if (this.preview) {
      this.user = PREVIEW_USER;
      this.paintAccount();
      void this.renderHome();
      return;
    }
    if (!isCloudConfigured()) {
      this.host.toast("Cloud save is being set up");
      return;
    }
    try {
      const token = await requestCloudToken("select_account");
      await this.afterSignIn(token);
      this.host.toast("Signed in to Google Drive");
    } catch (error) {
      this.host.toast(error instanceof Error ? error.message : "Could not sign in");
    }
  }

  private async afterSignIn(token: string): Promise<void> {
    this.user = await fetchCloudUser(token);
    this.sync = new CloudSync({
      drive: new DriveClient({ getToken: (force) => ensureCloudToken(Boolean(force)) }),
      deviceName: getDeviceName(),
    });
    this.paintAccount();
    this.setStatus(navigator.onLine ? "saved" : "offline");
    await this.flushQueue();
    if (!this.host.isEditor()) void this.renderHome();
  }

  private signOut(): void {
    signOutCloud();
    this.user = null;
    this.sync = null;
    this.paintAccount();
    this.setStatus(isCloudConfigured() || this.preview ? "signed-out" : "setup");
    void this.renderHome();
  }

  private driveOrThrow(): CloudSync {
    if (!this.sync) throw new Error("Sign in with Google first");
    return this.sync;
  }

  private async listSafe(): Promise<CloudProjectSummary[]> {
    try {
      return await this.driveOrThrow().listProjects();
    } catch {
      this.host.toast("Could not load cloud projects");
      return [];
    }
  }

  private cloudCard(summary: CloudProjectSummary): HTMLElement {
    const card = document.createElement("article");
    card.className = "project-card";
    card.dataset.testid = `cloud-card-${summary.title}`;
    const thumb = document.createElement("img");
    thumb.className = "project-thumb";
    thumb.alt = "";
    if (summary.thumbnailDataUrl) thumb.src = summary.thumbnailDataUrl;
    else {
      thumb.src =
        "data:image/svg+xml," +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#17324d"/><text x="160" y="98" fill="#e8d48b" font-size="22" text-anchor="middle">${summary.title}</text></svg>`,
        );
    }
    card.append(thumb);
    const title = document.createElement("h3");
    title.textContent = summary.title;
    card.append(title);
    const meta = document.createElement("p");
    meta.className = "hint";
    meta.textContent = `${formatCloudTime(summary.updatedAt)} · ${summary.deviceName}`;
    card.append(meta);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "primary";
    open.textContent = "Open";
    open.addEventListener("click", () => void this.openCloud(summary.folderId));
    card.append(open);
    card.addEventListener("click", (event) => {
      if (event.target instanceof HTMLButtonElement) return;
      void this.openCloud(summary.folderId);
    });
    return card;
  }

  private async openCloud(folderId: string): Promise<void> {
    if (this.preview) {
      this.host.toast("This is a preview of cloud projects");
      return;
    }
    try {
      const opened = await this.driveOrThrow().openProject(folderId);
      await saveProject(opened.project, false);
      this.host.openProject(opened.project);
      this.setStatus("saved");
    } catch (error) {
      this.host.toast(error instanceof Error ? error.message : "Could not open that cloud project");
    }
  }

  async saveToCloud(options: { quiet: boolean }): Promise<void> {
    if (this.preview) {
      if (!options.quiet) this.host.toast("Saved to Drive");
      this.setStatus("saved");
      return;
    }
    if (!isCloudConfigured()) {
      if (!options.quiet) this.host.toast("Cloud save is being set up");
      return;
    }
    if (!this.user) {
      if (!options.quiet) this.host.toast("Sign in with Google to save to Drive");
      return;
    }
    const project = this.host.getProject();
    if (!navigator.onLine) {
      await this.enqueue(project.id);
      this.setStatus("offline");
      if (!options.quiet) this.host.toast("Offline, will sync");
      return;
    }
    this.setStatus("saving");
    try {
      await this.host.saveLocal();
      const thumbnail = await this.host.makeThumbnail(project);
      const result = await this.driveOrThrow().saveProject(project, thumbnail);
      if (result.status === "conflict") {
        this.pendingConflict = { conflict: result.conflict, project, thumbnail };
        this.showConflict(result.conflict);
        this.setStatus("saved");
        return;
      }
      this.host.applyProject(result.project);
      await saveProject(result.project, false);
      await this.dequeue(project.id);
      this.setStatus("saved");
      if (!options.quiet) this.host.toast("Saved to Drive");
    } catch {
      await this.enqueue(project.id);
      this.setStatus(navigator.onLine ? "saving" : "offline");
      if (!options.quiet) this.host.toast(navigator.onLine ? "Could not save to Drive yet" : "Offline, will sync");
      if (navigator.onLine) this.setStatus("offline");
    }
  }

  private showConflict(conflict: CloudConflict): void {
    $("conflictMessage").textContent = conflict.message;
    $("conflictModal").classList.remove("hidden");
  }

  private async resolveConflict(choice: "open" | "copy"): Promise<void> {
    const pending = this.pendingConflict;
    $("conflictModal").classList.add("hidden");
    this.pendingConflict = null;
    if (!pending) return;
    if (choice === "open") {
      await this.openCloud(pending.conflict.folderId);
      return;
    }
    const copy = duplicateProject(pending.project, `${pending.project.title} copy`);
    this.host.applyProject(copy);
    await saveProject(copy);
    const result = await this.driveOrThrow().saveProject(copy, pending.thumbnail, { force: true });
    if (result.status === "saved") {
      this.host.applyProject(result.project);
      await saveProject(result.project, false);
      this.setStatus("saved");
      this.host.toast("Saved your work as a copy");
    }
  }

  private async uploadLocal(projectId: string): Promise<void> {
    const loaded = await loadProjectById(projectId);
    if (!loaded) return;
    this.host.applyProject(loaded);
    try {
      const thumbnail = await this.host.makeThumbnail(loaded);
      const result = await this.driveOrThrow().saveProject(loaded, thumbnail);
      if (result.status === "conflict") {
        this.pendingConflict = { conflict: result.conflict, project: loaded, thumbnail };
        this.showConflict(result.conflict);
        return;
      }
      await saveProject(result.project, false);
      this.host.toast("Uploaded to Drive");
      this.host.showHome();
    } catch {
      this.host.toast("Could not upload to Drive");
    }
  }

  private async enqueue(id: string): Promise<void> {
    const queue = await loadCloudQueue();
    queue.push(id);
    await saveCloudQueue(queue);
  }

  private async dequeue(id: string): Promise<void> {
    const queue = (await loadCloudQueue()).filter((item) => item !== id);
    await saveCloudQueue(queue);
  }

  private async flushQueue(): Promise<void> {
    if (!this.user || !navigator.onLine || this.preview) return;
    const queue = await loadCloudQueue();
    for (const id of queue) {
      const loaded = await loadProjectById(id);
      if (!loaded) {
        await this.dequeue(id);
        continue;
      }
      try {
        const thumbnail = await this.host.makeThumbnail(loaded);
        const result = await this.driveOrThrow().saveProject(loaded, thumbnail);
        if (result.status === "saved") {
          await saveProject(result.project, false);
          await this.dequeue(id);
        }
      } catch {
        this.setStatus("offline");
        return;
      }
    }
    if (this.status === "offline") this.setStatus("saved");
  }
}
