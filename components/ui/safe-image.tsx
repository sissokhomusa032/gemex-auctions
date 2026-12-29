"use client";

import type { ImgHTMLAttributes } from "react";

const DEFAULT_IMAGE = "/placeholder.svg";

// Shows the default picture when there is no image or it fails to load.
export function SafeImage({ src, alt = "", ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const fallback = (image: HTMLImageElement) => {
    if (!image.src.endsWith(DEFAULT_IMAGE)) image.src = DEFAULT_IMAGE;
  };
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt={alt} src={src || DEFAULT_IMAGE} onError={(event) => fallback(event.currentTarget)}
      // Catches images that failed before the page became interactive.
      ref={(image) => {
        if (image?.complete && !image.naturalWidth) fallback(image);
      }} />
  );
}
