"use client";

import { useCallback } from "react";

// Shows a chosen file before it is uploaded.
export function FilePreview({ file, className }: { file: File; className: string }) {
  // The temporary address lives exactly as long as the element that shows it.
  const show = useCallback((element: HTMLImageElement | HTMLVideoElement | null) => {
    if (!element) return;
    const url = URL.createObjectURL(file);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return file.type.startsWith("video/") ? (
    <video ref={show} muted controls className={className} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={show} alt={file.name} className={className} />
  );
}
