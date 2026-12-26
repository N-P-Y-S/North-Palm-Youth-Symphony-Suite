const DEVICE_KEY = "artistry_animate_device";

export function guessDeviceName(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  if (/Android|iPad|Tablet|Silk/i.test(userAgent) && !/Mobile/i.test(userAgent)) return "Tablet";
  if (/Android.*Mobile|iPhone|iPod/i.test(userAgent)) return "Phone";
  if (/Android/i.test(userAgent)) return "Tablet";
  return "Computer";
}

export function getDeviceName(): string {
  try {
    const stored = localStorage.getItem(DEVICE_KEY);
    if (stored?.trim()) return stored.trim();
    const guessed = guessDeviceName();
    localStorage.setItem(DEVICE_KEY, guessed);
    return guessed;
  } catch {
    return guessDeviceName();
  }
}

export function formatCloudTime(value: number | string): string {
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown time";
  return date.toLocaleString();
}

export function conflictPromptText(deviceName: string, when: number | string): string {
  const device = deviceName.trim() || "other device";
  return `A newer version was saved from your ${device} at ${formatCloudTime(when)}.`;
}
