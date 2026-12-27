"use client";

import { useEffect, useState } from "react";

// Shows a chosen file before it is uploaded.
export function FilePreview({ file, className }: { file: File; className: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  if (!url) return <div className={className} />;
  return file.type.startsWith("video/") ? (
    <video src={url} muted controls className={className} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={file.name} className={className} />
  );
}
