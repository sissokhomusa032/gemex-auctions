"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveLot } from "@/app/[lang]/auctioneer/actions";
import type { Dictionary } from "@/lib/i18n";
import type { Category } from "@/lib/lots";
import { fitsLimit, MEDIA_TYPES, uploadFile } from "@/lib/upload";
import { FilePreview } from "./file-preview";

export type LotValues = { name: string; categoryId: number; description: string; specifications: string; startingPrice: string; bidIncrement: string };
type Props = {
  lang: string; auctionId: number; id: number; initial: LotValues; categories: Category[]; t: Dictionary["lots"];
  back?: string; priceLocked?: boolean;
};

// A dropdown with a search box. Only listed categories can be chosen.
function CategorySelect({ categories, value, onChange, t }: { categories: Category[]; value: number; onChange: (id: number) => void; t: Dictionary["lots"] }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const chosen = categories.find((c) => c.id === value);
  const found = categories.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <p>{t.category}</p>
      <button type="button" aria-expanded={open} className="field mt-1 text-left" onClick={() => { setSearch(""); setOpen(!open); }}>
        {chosen?.name ?? t.chooseCategory}
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-background p-2 shadow-xl">
          <input autoFocus type="search" aria-label={t.searchCategory} placeholder={t.searchCategory} value={search}
            onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm" />
          <ul className="mt-2 max-h-56 overflow-y-auto">
            {found.map((c) => (
              <li key={c.id}>
                <button type="button" className={`w-full rounded-md px-3 py-2 text-left text-sm hover:bg-surface ${c.id === value ? "font-bold text-primary-strong" : ""}`}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(c.id); setOpen(false); }}>{c.name}</button>
              </li>
            ))}
            {!found.length && <li className="px-3 py-2 text-sm text-muted">{t.noCategory}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

// Adds thousands separators, like PHP number_format: 300000 becomes 300,000.
const withCommas = (value: string) => value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+$)/g, ",");

// Formats while typing and keeps the cursor after the same digit.
function formatMoney(event: React.FormEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  let digits = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, "").length;
  input.value = withCommas(input.value);
  let at = 0;
  while (digits > 0 && at < input.value.length) if (input.value[at++] !== ",") digits--;
  input.setSelectionRange(at, at);
}

export function LotForm({ lang, auctionId, id, initial, categories, t, back, priceLocked }: Props) {
  const router = useRouter();
  const [savedId, setSavedId] = useState(id);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setError("");
    setSaved(false);
    if (!categoryId) return setError(t.categoryRequired);
    // A new lot needs at least one photo.
    if (!savedId && !files.some((f) => f.type.startsWith("image/"))) return setError(t.imageRequired);
    if (!files.every(fitsLimit)) return setError(t.limits);
    setBusy(true);
    try {
      form.set("id", savedId ? String(savedId) : "");
      // The server gets plain numbers, without commas.
      for (const key of ["startingPrice", "bidIncrement"]) form.set(key, String(form.get(key)).replace(/,/g, ""));
      const result = await saveLot(form);
      if ("error" in result) return setError(t.errors[result.error]);
      // Keep the id, so a second try updates this lot and does not create another one.
      setSavedId(result.id);
      const failed: File[] = [];
      for (const file of files) {
        if (!(await uploadFile(file, auctionId, result.id, setProgress))) failed.push(file);
      }
      setFiles(failed);
      if (failed.length) return setError(`${t.uploadFailed} ${failed.map((f) => f.name).join(", ")}`);
      if (id) {
        setSaved(true);
      } else {
        // Clear the form, so the next new lot starts empty.
        element.reset();
        setSavedId(0);
        setCategoryId(0);
        router.push(back ?? `/${lang}/auctioneer/${auctionId}`);
      }
      router.refresh();
    } catch {
      setError(t.errors.server);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <form onSubmit={submit} className="rise space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="auctionId" value={auctionId} />
      <input type="hidden" name="categoryId" value={categoryId || ""} />
      <label className="block">{t.name}<input name="name" required maxLength={150} defaultValue={initial.name} className="field mt-1" /></label>
      <CategorySelect categories={categories} value={categoryId} onChange={setCategoryId} t={t} />
      <label className="block">{t.description}<textarea name="description" required maxLength={5000} rows={5} defaultValue={initial.description} className="field mt-1" /></label>
      <label className="block">{t.specifications}<textarea name="specifications" maxLength={5000} rows={5} defaultValue={initial.specifications} placeholder={t.specsHint} className="field mt-1" /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">{t.startingPrice}<input type="text" inputMode="numeric" name="startingPrice" required readOnly={priceLocked} pattern="[1-9][0-9,]*" defaultValue={withCommas(initial.startingPrice.split(".")[0])} onInput={formatMoney} className="field mt-1" /></label>
        <label className="block">{t.bidIncrement}<input type="text" inputMode="numeric" name="bidIncrement" required readOnly={priceLocked} pattern="[1-9][0-9,]*" defaultValue={withCommas(initial.bidIncrement.split(".")[0])} onInput={formatMoney} className="field mt-1" /></label>
      </div>
      <div>
        <p>{t.images}</p>
        <p className="text-sm text-muted">{t.limits}</p>
        <input type="file" multiple aria-label={t.images} accept={MEDIA_TYPES} className="field mt-2"
          onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
        {files.length > 0 && (
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="overflow-hidden rounded-xl border border-border">
                <FilePreview file={file} className="aspect-square w-full object-cover" />
                <button type="button" className="w-full p-2 text-sm font-semibold text-danger" disabled={busy}
                  onClick={() => setFiles(files.filter((_, i) => i !== index))}>{t.remove}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p role="alert" className="break-words text-danger">{error}</p>}
      {saved && <p role="status" className="text-success">{t.saved}</p>}
      <button type="submit" className="btn" disabled={busy}>{progress === null ? t.save : `${t.uploading} ${progress}%`}</button>
    </form>
  );
}
