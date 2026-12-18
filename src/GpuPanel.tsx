import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CircuitBoard } from "lucide-react";

type Adapter = {
  id: string;
  name: string;
  vendorId: number;
  dedicatedTotal: number;
  sharedTotal: number;
  dedicatedUsed: number | null;
  sharedUsed: number | null;
  utilization: number | null;
};
type GpuSnapshot = {
  status: "loading" | "ready" | "unavailable" | "stale";
  adapters: Adapter[];
  sampleId: number;
};
const labels = {
  sk: {
    title: "Grafické adaptéry", loading: "Načítavam grafické adaptéry…",
    unavailable: "Údaje GPU nie sú dostupné.", stale: "Meranie GPU nie je aktuálne.",
    empty: "Nenašli sa hardvérové grafické adaptéry.",
    preview: "Meranie GPU je dostupné v desktopovej aplikácii.",
    utilization: "Vyťaženie (najvyťaženejší engine)",
    dedicated: "Vyhradená grafická pamäť", shared: "Zdieľaná systémová pamäť",
    unknown: "Nedostupné", used: "Použité", capacity: "Kapacita",
    history: "História vyťaženia", pending: "Čakám na merania",
    source: "Windows DXGI / výkonnostné počítadlá · približne každé 3 s",
    partial: "Niektoré počítadlá ovládač neposkytuje.",
  },
  en: {
    title: "Graphics adapters", loading: "Loading graphics adapters…",
    unavailable: "GPU data unavailable.", stale: "GPU readings are stale.",
    empty: "No hardware graphics adapters detected.",
    preview: "GPU readings are available in the desktop app.",
    utilization: "Utilization (busiest engine)",
    dedicated: "Dedicated graphics memory", shared: "Shared system memory",
    unknown: "Unavailable", used: "Used", capacity: "Capacity",
    history: "Utilization history", pending: "Waiting for readings",
    source: "Windows DXGI / performance counters · approximately every 3 s",
    partial: "Some counters are not provided by the driver.",
  },
};
type Labels = typeof labels.en;
const vendor = (id: number) => (({ 0x10de: "NVIDIA", 0x1002: "AMD", 0x8086: "Intel" } as Record<number, string>)[id] ?? ("PCI 0x" + id.toString(16).padStart(4, "0")));
const gib = (n: number | null, t: Labels) => n === null ? t.unknown : (n / 1073741824).toFixed(2) + " GiB";
function Memory({ name, used, capacity, t }: { name: string; used: number | null; capacity: number; t: Labels }) {
  return <div className="gpu-memory">
    <h3>{name}</h3>
    <div className="metric-facts">
      <div><span>{t.used}</span><strong>{gib(used, t)}</strong></div>
      <div><span>{t.capacity}</span><strong>{gib(capacity, t)}</strong></div>
    </div>
    {used !== null && capacity > 0 && <div className="meter"><div style={{width: Math.min(100, used / capacity * 100) + "%"}} /></div>}
  </div>;
}
export default function GpuPanel({ lang, native, compact = false }: { lang: "sk" | "en"; native: boolean; compact?: boolean }) {
  const t = labels[lang];
  const [data, setData] = useState<GpuSnapshot | null>(null);
  const [history, setHistory] = useState<Record<string, (number | null)[]>>({});
  useEffect(() => {
    if (!native) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastId: number | null = null;
    async function read() {
      try {
        const sample = await invoke<GpuSnapshot>("gpu_snapshot");
        if (stopped) return;
        setData(sample);
        if (sample.status === "ready" && sample.sampleId !== lastId) {
          lastId = sample.sampleId;
          setHistory(old => Object.fromEntries(sample.adapters.map(a => [a.id, [...(old[a.id] ?? []), a.utilization].slice(-40)])));
        } else if (sample.status !== "ready") {
          setHistory({});
          lastId = null;
        }
      } catch {
        if (!stopped) {
          setData({ status: "unavailable", adapters: [], sampleId: 0 });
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
  const message = !native ? t.preview : !data || data.status === "loading" ? t.loading : data.status === "stale" ? t.stale : data.status === "unavailable" ? t.unavailable : data.adapters.length === 0 ? t.empty : null;
  return <section className="panel gpu">
    <div className="panel-title"><h2><CircuitBoard size={18} /> {t.title}</h2><span className="muted">{data?.status === "ready" ? data.adapters.length : "—"}</span></div>
    {message ? <p role="status">{message}</p> : <>
      <div className="gpu-grid">
        {data?.adapters.map(a => <article className="gpu-card" key={a.id}>
          <div className="gpu-heading"><div><div className="muted">{vendor(a.vendorId)}</div><h3>{a.name || t.unknown}</h3></div><CircuitBoard size={25} /></div>
          <div className="value">{a.utilization === null ? "—" : a.utilization + "%"}</div>
          <div className="muted">{t.utilization}</div>
          {a.utilization !== null && <div className="meter"><div style={{width: a.utilization + "%"}} /></div>}
          <div className="gpu-memory-grid">
            <Memory name={t.dedicated} used={a.dedicatedUsed} capacity={a.dedicatedTotal} t={t} />
            {!compact && <Memory name={t.shared} used={a.sharedUsed} capacity={a.sharedTotal} t={t} />}
          </div>
          {!compact && <div className="gpu-history">
            <h3>{t.history}</h3>
            <div className="spark" aria-label={t.history}>
              {history[a.id]?.some(v => v !== null) ? Array.from({length: 40}, (_, i) => {
                const readings = history[a.id];
                const value = readings[i - 40 + readings.length];
                return <i key={i} style={{height: value == null ? "0%" : value + "%", opacity: value == null ? 0 : 1}} />;
              }) : <span>{t.pending}</span>}
            </div>
          </div>}
          {(a.utilization === null || a.dedicatedUsed === null || a.sharedUsed === null) && <p className="muted gpu-note">{t.partial}</p>}
        </article>)}
      </div>
      <p className="muted gpu-note">{t.source}</p>
    </>}
  </section>;
}
