import type { MessageKey } from "./lib/i18n";

export interface SuiteApp {
  id: string;
  nameKey: MessageKey;
  href: string;
  icon: string;
  version: string;
  liveUrl: string;
}

/** Add future NPYS apps here. Coming Soon slots fill the rest of the 2-column grid. */
export const SUITE_APPS: SuiteApp[] = [
  {
    id: "donation-tracker",
    nameKey: "donationTracker",
    href: "./donation-tracker/",
    icon: "donation-tracker-icon.png",
    version: "v1.0.0",
    liveUrl: "./donation-tracker/",
  },
];

export const COMING_SOON_SLOTS = 2;

export const SUITE_VERSION = "v1.0.1";

export const CANONICAL_SUITE_URL =
  "https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/";
