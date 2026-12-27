export type DocumentDownloadSource = string | Blob;

//===================================================================

// The component that consumes a Blob owns its temporary URL. Existing URL
// callbacks retain ownership of their URLs (including remote and Data URLs).
export function downloadDocumentSource(
  source: DocumentDownloadSource,
  fileName: string
): void {
  if (!source || typeof document === 'undefined') return;

  let objectUrl: string | undefined;
  let anchor: HTMLAnchorElement | undefined;

  try {
    const downloadUrl =
      typeof source === 'string'
        ? source
        : (objectUrl = URL.createObjectURL(source));

    anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    // Defer release until the browser has consumed the download click.
    // Also release if creating or clicking the anchor failed.
    try {
      anchor?.remove();
    } finally {
      if (objectUrl) {
        const url = objectUrl;

        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    }
  }
}
