import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { HardDrive, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";

type Volume = {
  drive: string;
  label: string | null;
  fileSystem: string | null;
  removable: boolean;
  totalBytes: number | null;
  freeBytes: number | null;
  readBytesPerSecond: number | null;
  writeBytesPerSecond: number | null;
  activePercent: number | null;
};
type StorageSnapshot = {
  status: "loading" | "ready" | "unavailable" | "stale";
  volumes: Volume[];
  sampleId: number;
};
type Reading = { read: number | null; write: number | null };
const labels = {
  sk: {
    title: "Diskové jednotky", loading: "Načítavam jednotky…",
    unavailable: "Údaje diskov nie sú dostupné.", stale: "Meranie diskov nie je aktuálne.",
    empty: "Nenašli sa lokálne ani vymeniteľné jednotky.",
    preview: "Meranie diskov je dostupné v desktopovej aplikácii.",
    used: "Použité", free: "Voľné", capacity: "Kapacita", fs: "Súborový systém",
    fixed: "Lokálna jednotka", removable: "Vymeniteľná jednotka", unknown: "Nedostupné",
    read: "Čítanie", write: "Zápis", active: "Aktívny čas", history: "História prenosu",
    pending: "Čakám na merania", scale: "Maximum grafu", source: "Logické jednotky Windows · približne každé 3 s",
    partial: "Niektoré počítadlá nie sú dostupné.",
  },
  en: {
    title: "Storage volumes", loading: "Loading volumes…",
    unavailable: "Storage data unavailable.", stale: "Storage readings are stale.",
    empty: "No local or removable volumes found.",
    preview: "Storage readings are available in the desktop app.",
    used: "Used", free: "Free", capacity: "Capacity", fs: "File system",
    fixed: "Local volume", removable: "Removable volume", unknown: "Unavailable",
    read: "Read", write: "Write", active: "Active time", history: "Transfer history",
    pending: "Waiting for readings", scale: "Chart maximum", source: "Windows logical volumes · approximately every 3 s",
    partial: "Some counters are unavailable.",
  },
};
type Labels = typeof labels.en;
function size(value: number | null, lang: "sk" | "en", rate = false) {
  if (value === null) return "—";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let n = value;
  let unit = 0;
  while (n >= 1024 && unit < units.length - 1) { n /= 1024; unit++; }
  return n.toLocaleString(lang === "sk" ? "sk-SK" : "en-US", { maximumFractionDigits: unit === 0 ? 0 : 1 }) + " " + units[unit] + (rate ? "/s" : "");
}
function VolumeCard({ volume: v, history, t, lang, compact }: { volume: Volume; history: Reading[]; t: Labels; lang: "sk" | "en"; compact: boolean }) {
  const used = v.freeBytes !== null && v.totalBytes !== null ? v.totalBytes - v.freeBytes : null;
  const percent = used !== null && v.totalBytes ? used / v.totalBytes * 100 : null;
  const peak = Math.max(0, ...history.flatMap(r => [r.read ?? 0, r.write ?? 0]));
  const hasHistory = history.some(r => r.read !== null || r.write !== null);
  const number = (n: number | null) => n === null ? "—" : n.toFixed(1) + "%";
  return <article className="storage-card">
    <div className="storage-heading">
      <span className="storage-icon"><HardDrive size={23}/></span>
      <div><h3>{v.drive} {v.label ?? ""}</h3><span className="muted">{v.removable ? t.removable : t.fixed} {v.fileSystem ? " · " + v.fileSystem : ""}</span></div>
      <strong className={percent !== null && percent >= 90 ? "storage-warning" : ""}>{number(percent)}</strong>
    </div>
    <div className="storage-capacity">
      <div><span className="muted">{t.used}</span><strong>{size(used, lang)}</strong></div>
      <div><span className="muted">{t.free}</span><strong>{size(v.freeBytes, lang)}</strong></div>
      <div><span className="muted">{t.capacity}</span><strong>{size(v.totalBytes, lang)}</strong></div>
    </div>
    {percent !== null && <div className={"meter "+(percent >= 90 ? "storage-high" : "")}><div style={{width: percent + "%"}}/></div>}
    <div className="storage-speeds">
      <div><span><ArrowDownToLine size={16}/> {t.read}</span><strong>{size(v.readBytesPerSecond, lang, true)}</strong></div>
      <div><span><ArrowUpFromLine size={16}/> {t.write}</span><strong>{size(v.writeBytesPerSecond, lang, true)}</strong></div>
      <div><span>{t.active}</span><strong>{number(v.activePercent)}</strong></div>
    </div>
    {!compact && <div className="storage-history">
      <div className="panel-title"><h3>{t.history}</h3><span className="muted">{hasHistory ? t.scale + ": " + size(peak, lang, true) : ""}</span></div>
      <div className="storage-legend"><span><i/> {t.read}</span><span><i/> {t.write}</span></div>
      <div className="storage-chart" aria-label={t.history}>
        {!hasHistory ? <span className="muted">{t.pending}</span> : Array.from({length: 40}, (_, i) => {
          const reading = history[i - 40 + history.length];
          const scale = (n: number | null | undefined) => n == null || peak === 0 ? 0 : n / peak * 100;
          return <div key={i} className="storage-bars"><i style={{height: scale(reading?.read) + "%"}}/><i style={{height: scale(reading?.write) + "%"}}/></div>;
        })}
      </div>
    </div>}
    {(percent === null || v.readBytesPerSecond === null || v.writeBytesPerSecond === null || v.activePercent === null) && <p className="muted storage-note">{t.partial}</p>}
  </article>;
}
export default function StoragePanel({ lang, native, compact = false }: { lang: "sk" | "en"; native: boolean; compact?: boolean }) {
  const t = labels[lang];
  const [data, setData] = useState<StorageSnapshot | null>(null);
  const [history, setHistory] = useState<Record<string, Reading[]>>({});
  useEffect(() => {
    if (!native) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastId: number | null = null;
    async function read() {
      try {
        const sample = await invoke<StorageSnapshot>("storage_snapshot");
        if (stopped) return;
        setData(sample);
        if (sample.status === "ready" && sample.sampleId !== lastId) {
          lastId = sample.sampleId;
          setHistory(old => Object.fromEntries(sample.volumes.map(v => [v.drive, [...(old[v.drive] ?? []), {read:v.readBytesPerSecond,write:v.writeBytesPerSecond}].slice(-40)])));
        } else if (sample.status !== "ready") {
          setHistory({});
          lastId = null;
        }
      } catch {
        if (!stopped) {
          setData({ status: "unavailable", volumes: [], sampleId: 0 });
          setHistory({});
          lastId = null;
        }
      } finally {
        if (!stopped) timer = setTimeout(read, 1000);
      }
    }
    void read();
    return () => { stopped = true; clearTimeout(timer); };
  }, [native]);
  const message = !native ? t.preview : !data || data.status === "loading" ? t.loading : data.status === "stale" ? t.stale : data.status === "unavailable" ? t.unavailable : data.volumes.length === 0 ? t.empty : null;
  return <section className="panel storage">
    <div className="panel-title"><h2><HardDrive size={18}/> {t.title}</h2><span className="muted">{data?.status === "ready" ? data.volumes.length : "—"}</span></div>
    {message ? <p role="status">{message}</p> : <>
      <div className="storage-grid">
        {data?.volumes.map(v => <VolumeCard key={v.drive} volume={v} history={history[v.drive] ?? []} t={t} lang={lang} compact={compact}/>)}
      </div>
      <p className="muted storage-note">{t.source}</p>
    </>}
  </section>;
}
