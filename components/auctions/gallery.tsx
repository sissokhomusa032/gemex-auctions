import type { Media } from "@/lib/media";

// The first item is large; videos keep their controls, photos open full size.
export function Gallery({ items, title }: { items: Media[]; title: string }) {
  if (!items.length) return null;
  return (
    <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((item, index) => (
        <li key={item.id} className={`rise overflow-hidden rounded-2xl bg-surface ${index === 0 ? "col-span-2 row-span-2" : ""}`}>
          {item.mime.startsWith("video/") ? (
            <video src={`/api/media/${item.id}`} controls preload="metadata" className="aspect-square h-full w-full object-contain" />
          ) : (
            <a href={`/api/media/${item.id}`} target="_blank" className="block h-full overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/media/${item.id}`} alt={title} loading="lazy" className="aspect-square h-full w-full object-cover transition duration-500 hover:scale-105" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
