"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveAuction, type AuctionValues } from "@/app/[lang]/auctioneer/actions";
import { AuctioneerPicker, type Person } from "@/components/admin/auctioneer-picker";
import type { Dictionary } from "@/lib/i18n";
import { fitsLimit, IMAGE_TYPES, uploadFile } from "@/lib/upload";
import { FilePreview } from "./file-preview";
import "./auction-table.css";

// assign and base are for administrators: choose the auctioneer and stay in the admin pages.
type Props = {
  lang: string; id: number; bannerId: number | null; initial: AuctionValues; t: Dictionary["auctioneer"]; onSaved?: () => void;
  assign?: { people: Person[]; ownerId: number; locked?: boolean; current?: string }; base?: string;
};

export function AuctionForm({ lang, id, bannerId, initial, t, onSaved, assign, base }: Props) {
  const router = useRouter();
  const [ownerId, setOwnerId] = useState(assign?.ownerId ?? 0);
  const [savedId, setSavedId] = useState(id);
  const [banner, setBanner] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setError("");
    if (assign && !id && !ownerId) return setError("Choose the assigned auctioneer.");
    if (!bannerId && !banner) return setError(t.bannerRequired);
    if (banner && (!IMAGE_TYPES.split(",").includes(banner.type) || !fitsLimit(banner))) return setError(t.bannerHint);
    setBusy(true);
    try {
      form.set("id", savedId ? String(savedId) : "");
      const result = await saveAuction(form);
      if ("error" in result) return setError(t.errors[result.error]);
      // Keep the id, so a second try updates this auction and does not create another one.
      setSavedId(result.id);
      if (banner && !(await uploadFile(banner, result.id, null, setProgress))) return setError(t.bannerFailed);
      setBanner(null);
      // Clear the form, so the next new auction starts empty.
      if (!id) {
        element.reset();
        setSavedId(0);
        setOwnerId(0);
      }
      onSaved?.();
      router.push(`${base ?? `/${lang}/auctioneer`}/${result.id}`);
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
      {assign && (
        <div>
          <p className="mb-1">Assigned auctioneer</p>
          <input type="hidden" name="ownerId" value={ownerId || ""} />
          {assign.locked ? (
            <p className="text-sm text-muted">{assign.current} (cannot change after a live session was opened)</p>
          ) : (
            <AuctioneerPicker people={assign.people} value={ownerId} all={assign.current ?? "Choose auctioneer"} onChange={setOwnerId} />
          )}
        </div>
      )}
      <label className="block">{t.name}<input name="title" required maxLength={150} defaultValue={initial.title} className="field mt-1" /></label>
      <label className="block">{t.description}<textarea name="description" required maxLength={5000} rows={5} defaultValue={initial.description} className="field mt-1" /></label>
      <label className="block">{t.location}<input name="location" required maxLength={150} defaultValue={initial.location} className="field mt-1" /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">{t.date}<input type="date" name="date" required defaultValue={initial.date} className="field mt-1" /></label>
        <label className="block">{t.time}<input type="time" name="time" required defaultValue={initial.time} className="field mt-1" /></label>
      </div>
      <div>
        <p>{t.banner}</p>
        <p className="text-sm text-muted">{t.bannerHint}</p>
        {banner ? (
          <FilePreview file={banner} className="mt-2 aspect-[16/7] w-full rounded-xl border border-border object-cover" />
        ) : bannerId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/media/${bannerId}`} alt="" className="mt-2 aspect-[16/7] w-full rounded-xl border border-border object-cover" />
        ) : null}
        <input type="file" aria-label={t.banner} accept={IMAGE_TYPES} className="field mt-2"
          onChange={(e) => setBanner(e.target.files?.[0] ?? null)} />
      </div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <button type="submit" className="btn" disabled={busy}>{progress === null ? t.save : `${t.uploading} ${progress}%`}</button>
    </form>
  );
}
