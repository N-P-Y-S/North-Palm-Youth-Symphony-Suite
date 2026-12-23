export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function shareBlob(
  blob: Blob,
  filename: string,
  mime: string,
  title: string,
  text: string,
): Promise<"shared" | "fallback"> {
  const file = new File([blob], filename, { type: mime });
  const payload: ShareData = { files: [file], title, text };
  if (navigator.share && navigator.canShare && navigator.canShare(payload)) {
    await navigator.share(payload);
    return "shared";
  }
  downloadBlob(blob, filename);
  return "fallback";
}
