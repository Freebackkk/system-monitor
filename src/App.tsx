import StoragePanel from "./StoragePanel";
import GpuPanel from "./GpuPanel";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  CircuitBoard,
  HardDrive,
  Cpu,
  MemoryStick,
  LayoutDashboard,
  Settings,
  RefreshCw,
  Info,
  Monitor,
  Clock,
  CircleAlert,
  CheckCircle2,
} from "lucide-react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { check } from "@tauri-apps/plugin-updater";
import type { Update } from "@tauri-apps/plugin-updater";

type Lang = "sk" | "en";
type Mode = "auto" | "manual" | "off";
type Page = "overview" | "gpu" | "storage" | "settings" | "updates" | "about";
type Snapshot = {
  cpuPercent: number;
  cpuFrequencyMhz: number;
  perCorePercent: number[];
  memoryUsed: number;
  memoryAvailable: number;
  memoryTotal: number;
  swapUsed: number;
  swapTotal: number;
  cpuName: string;
  physicalCores: number | null;
  logicalCores: number;
  os: string;
  uptimeSeconds: number;
};
type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "current"
  | "downloading"
  | "installing"
  | "error"
  | "disabled";
const native = isTauri();
const updaterEnabled =
  native && import.meta.env.VITE_UPDATER_ENABLED === "true";
const copy = {
  sk: {
    overview: "Prehľad",
    gpu: "Grafická karta",
    storage: "Disky",
    storageSubtitle: "Kapacita a aktuálny prenos diskových jednotiek",
    gpuSubtitle: "Vyťaženie a pamäť grafických adaptérov",
    settings: "Nastavenia",
    updates: "Aktualizácie",
    about: "O aplikácii",
    system: "Stav systému",
    live: "Živé údaje",
    offline: "Údaje nedostupné",
    waiting: "Načítavam údaje...",
    subtitle: "Aktuálny stav počítača",
    cpu: "Procesor",
    memory: "Operačná pamäť",
    cores: "Logické jadrá",
    physicalCores: "Fyzické jadrá",
    frequency: "Max. frekvencia",
    availableMemory: "Dostupná RAM",
    swap: "Odkladací priestor",
    perCore: "Vyťaženie jednotlivých jadier",
    used: "Použité",
    total: "Celková kapacita",
    history: "Posledné merania",
    systemInfo: "Informácie o systéme",
    os: "Operačný systém",
    uptime: "Čas od spustenia",
    language: "Jazyk rozhrania",
    interval: "Interval merania",
    automatic: "Automatická inštalácia",
    manual: "Iba manuálne potvrdenie",
    off: "Vypnutá automatická kontrola",
    mode: "Režim aktualizácií",
    version: "Aktuálna verzia",
    check: "Skontrolovať aktualizácie",
    install: "Stiahnuť a nainštalovať",
    disabled: "Aktualizácie nie sú nakonfigurované v tomto zostavení.",
    idle: "Pripravené na kontrolu.",
    checking: "Kontrolujem dostupnosť aktualizácií...",
    available: "Dostupná verzia",
    current: "Používaš najnovšiu verziu.",
    downloading: "Sťahujem podpísanú aktualizáciu...",
    installing:
      "Inštalujem aktualizáciu. Aplikácia sa ukončí a inštalátor ju znova spustí.",
    error: "Aktualizácia sa nepodarila. Skús to znova.",
    preview:
      "Webový náhľad – skutočné merania sú dostupné v desktopovej aplikácii.",
    readError: "Meranie zlyhalo. Ďalší pokus prebehne automaticky.",
    aboutText:
      "Lokálny monitor systému pre Windows. Údaje z počítača sa neposielajú na server.",
    releaseText: "Verzia 0.4.0 – monitorovanie diskových jednotiek.",
    updateText:
      "Automatická kontrola pri štarte, každých 30 minút a po obnovení pripojenia. Aktualizácia musí mať platný podpis.",
    noHistory: "Čakám na merania",
    seconds: "s",
    hours: "h",
    minutes: "min",
  },
  en: {
    overview: "Overview",
    gpu: "Graphics",
    storage: "Storage",
    storageSubtitle: "Storage capacity and live transfer rates",
    gpuSubtitle: "Graphics adapter utilization and memory",
    settings: "Settings",
    updates: "Updates",
    about: "About",
    system: "System status",
    live: "Live data",
    offline: "Data unavailable",
    waiting: "Loading metrics...",
    subtitle: "Current computer performance",
    cpu: "Processor",
    memory: "Memory",
    cores: "Logical cores",
    physicalCores: "Physical cores",
    frequency: "Max frequency",
    availableMemory: "Available memory",
    swap: "Swap",
    perCore: "Per-core utilization",
    used: "Used",
    total: "Total capacity",
    history: "Recent readings",
    systemInfo: "System information",
    os: "Operating system",
    uptime: "Uptime",
    language: "Interface language",
    interval: "Sampling interval",
    automatic: "Automatic installation",
    manual: "Manual confirmation only",
    off: "Disable automatic checks",
    mode: "Update mode",
    version: "Current version",
    check: "Check for updates",
    install: "Download and install",
    disabled: "Updates are not configured in this build.",
    idle: "Ready to check.",
    checking: "Checking for updates...",
    available: "Available version",
    current: "You are on the latest version.",
    downloading: "Downloading signed update...",
    installing:
      "Installing update. The app will exit and the installer will launch it again.",
    error: "Update failed. Please try again.",
    preview: "Web preview – real monitoring is available in the desktop app.",
    readError: "Sampling failed. Retrying automatically.",
    aboutText:
      "Local system monitor for Windows. Computer metrics are not sent to a server.",
    releaseText: "Version 0.4.0 – storage volume monitoring.",
    updateText:
      "Checks at launch, every 30 minutes and when connectivity returns. Updates must be signed.",
    noHistory: "Waiting for readings",
    seconds: "s",
    hours: "h",
    minutes: "min",
  },
};
function read(key: string, fallback: string) {
  try {
    return localStorage.getItem("system-monitor." + key) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem("system-monitor." + key, value);
  } catch {
    /* storage unavailable */
  }
}
function gib(v: number) {
  return (v / 1073741824).toFixed(1) + " GiB";
}
function percent(n: number) {
  return Math.max(0, Math.min(100, n));
}
function Spark({ values, empty }: { values: number[]; empty: string }) {
  return (
    <div className="spark" aria-label={empty}>
      {values.length ? (
        Array.from({ length: 40 }, (_, i) => {
          const v = values[i - 40 + values.length];
          return (
            <i
              key={i}
              style={{
                height: v === undefined ? "0%" : Math.max(3, percent(v)) + "%",
                opacity: v === undefined ? 0 : 1,
              }}
            />
          );
        })
      ) : (
        <span>{empty}</span>
      )}
    </div>
  );
}
export default function App() {
  const [lang, setLang] = useState<Lang>(() =>
    read("lang", "sk") === "en" ? "en" : "sk",
  );
  const [mode, setMode] = useState<Mode>(() => {
    const m = read("mode", "auto");
    return m === "manual" || m === "off" ? m : "auto";
  });
  const [interval, setIntervalMs] = useState(() => {
    const n = Number(read("interval", "2000"));
    return [1000, 2000, 5000].includes(n) ? n : 2000;
  });
  const [page, setPage] = useState<Page>("overview");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [history, setHistory] = useState<{ cpu: number[]; ram: number[] }>({
    cpu: [],
    ram: [],
  });
  const [samplingError, setSamplingError] = useState(false);
  const [version, setVersion] = useState("0.4.0");
  const [status, setStatus] = useState<UpdateStatus>(
    updaterEnabled ? "idle" : "disabled",
  );
  const [available, setAvailable] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const pending = useRef<Update | null>(null);
  const busy = useRef(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const t = copy[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    save("lang", lang);
  }, [lang]);
  useEffect(() => {
    save("mode", mode);
  }, [mode]);
  useEffect(() => {
    save("interval", String(interval));
  }, [interval]);
  useEffect(() => {
    if (native)
      getVersion()
        .then(setVersion)
        .catch(() => {});
  }, []);
  useEffect(() => {
    if (!native) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function sample() {
      try {
        const data = await invoke<Snapshot>("snapshot");
        if (stopped) return;
        setSnapshot(data);
        setSamplingError(false);
        setHistory((h) => ({
          cpu: [...h.cpu, percent(data.cpuPercent)].slice(-40),
          ram: [
            ...h.ram,
            data.memoryTotal
              ? percent((data.memoryUsed / data.memoryTotal) * 100)
              : 0,
          ].slice(-40),
        }));
      } catch {
        if (!stopped) setSamplingError(true);
      } finally {
        if (!stopped) timer = setTimeout(sample, interval);
      }
    }
    timer = setTimeout(sample, 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [interval]);

  const installUpdate = useCallback(async (update: Update) => {
    setStatus("downloading");
    setProgress(null);
    let received = 0;
    let total: number | undefined;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength;
          received = 0;
          setProgress(total ? 0 : null);
        }
        if (event.event === "Progress") {
          received += event.data.chunkLength;
          setProgress(total ? percent((received / total) * 100) : null);
        }
        if (event.event === "Finished") {
          setProgress(100);
          setStatus("installing");
        }
      });
      setStatus("installing");
    } catch {
      setStatus("error");
      setProgress(null);
      if (pending.current === update) pending.current = null;
      await update.close().catch(() => {});
    }
  }, []);
  const checkUpdate = useCallback(
    async (manual: boolean) => {
      if (
        !updaterEnabled ||
        busy.current ||
        (!manual && modeRef.current === "off")
      )
        return;
      busy.current = true;
      setStatus("checking");
      setAvailable("");
      setProgress(null);
      try {
        if (pending.current) {
          await pending.current.close().catch(() => {});
          pending.current = null;
        }
        const update = await check({ timeout: 20000 });
        if (!update) {
          setStatus("current");
          return;
        }
        pending.current = update;
        setAvailable(update.version);
        setStatus("available");
        if (modeRef.current === "auto") await installUpdate(update);
      } catch {
        setStatus("error");
      } finally {
        busy.current = false;
      }
    },
    [installUpdate],
  );
  useEffect(() => {
    if (!updaterEnabled || mode === "off") return;
    const run = () => {
      void checkUpdate(false);
    };
    const initial = setTimeout(run, 1500);
    const timer = setInterval(run, 30 * 60 * 1000);
    window.addEventListener("online", run);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      window.removeEventListener("online", run);
    };
  }, [mode, checkUpdate]);
  const manualInstall = async () => {
    if (busy.current || !pending.current) return;
    busy.current = true;
    try {
      await installUpdate(pending.current);
    } finally {
      busy.current = false;
    }
  };
  const updateBusy = ["checking", "downloading", "installing"].includes(status);
  const ram =
    snapshot && snapshot.memoryTotal
      ? percent((snapshot.memoryUsed / snapshot.memoryTotal) * 100)
      : null;
  const live = native && !!snapshot && !samplingError;
  const nav = [
    { id: "overview", icon: LayoutDashboard },
    { id: "gpu", icon: CircuitBoard },
    { id: "storage", icon: HardDrive },
    { id: "settings", icon: Settings },
    { id: "updates", icon: RefreshCw },
    { id: "about", icon: Info },
  ] as const;
  return (
    <div className="app">
      <aside>
        <div className="brand">
          <div className="mark">
            <Activity size={25} />
          </div>
          <div>
            System Monitor<small>Windows desktop</small>
          </div>
        </div>
        <nav>
          {nav.map(({ id, icon: Icon }) => (
            <button
              key={id}
              className={page === id ? "active" : ""}
              onClick={() => setPage(id)}
            >
              <Icon size={19} />
              {t[id]}
              {id === "updates" && status === "available" && (
                <b className="notice" />
              )}
            </button>
          ))}
        </nav>
        <div className="sidefoot">
          <span className="statusdot" />
          <span>v{version}</span>
          <span className="spacer" />
          <span>SK / EN</span>
        </div>
      </aside>
      <main>
        <header>
          <div>
            <h1>{t[page]}</h1>
            <p>
              {page === "overview"
                ? t.subtitle
                : page === "gpu"
                  ? t.gpuSubtitle
                : page === "storage"
                  ? t.storageSubtitle
                : page === "updates"
                  ? t.updateText
                  : page === "about"
                    ? "System Monitor"
                    : t.language + " · " + t.interval}
            </p>
          </div>
          <div className={"chip " + (live ? "live" : "")}>
            <span />{" "}
            {live
              ? t.live
              : native
                ? samplingError
                  ? t.offline
                  : t.waiting
                : "Preview"}
          </div>
        </header>
        {!native && (
          <div className="banner">
            <CircleAlert size={18} />
            {t.preview}
          </div>
        )}
        {samplingError && (
          <div className="banner" role="status">
            <CircleAlert size={18} />
            {t.readError}
          </div>
        )}
        {page === "overview" && (
          <>
            <section className="grid">
              <article className="metric">
                <div className="metric-head">
                  <span className="metric-icon cpu">
                    <Cpu size={21} />
                  </span>
                  <h2>{t.cpu}</h2>
                </div>
                <div className="value">
                  {snapshot
                    ? percent(snapshot.cpuPercent).toFixed(1) + "%"
                    : "—"}
                </div>
                <div className="muted ellipsis">{snapshot?.cpuName || "—"}</div>
                <div className="meter">
                  <div
                    style={{ width: percent(snapshot?.cpuPercent ?? 0) + "%" }}
                  />
                </div>
                <div className="metric-facts">
                  <div>
                    <span>{t.frequency}</span>
                    <strong>
                      {snapshot?.cpuFrequencyMhz ? snapshot.cpuFrequencyMhz + " MHz" : "—"}
                    </strong>
                  </div>
                  <div>
                    <span>{t.physicalCores}</span>
                    <strong>{snapshot?.physicalCores ?? "—"}</strong>
                  </div>
                  <div>
                    <span>{t.cores}</span>
                    <strong>{snapshot?.logicalCores ?? "—"}</strong>
                  </div>
                </div>
              </article>
              <article className="metric ram">
                <div className="metric-head">
                  <span className="metric-icon memory">
                    <MemoryStick size={21} />
                  </span>
                  <h2>{t.memory}</h2>
                </div>
                <div className="value">
                  {ram === null ? "—" : ram.toFixed(1) + "%"}
                </div>
                <div className="muted">
                  {snapshot
                    ? gib(snapshot.memoryUsed) +
                      " / " +
                      gib(snapshot.memoryTotal)
                    : "—"}
                </div>
                <div className="meter">
                  <div style={{ width: (ram ?? 0) + "%" }} />
                </div>
                <div className="metric-facts">
                  <div>
                    <span>{t.availableMemory}</span>
                    <strong>
                      {snapshot ? gib(snapshot.memoryAvailable) : "—"}
                    </strong>
                  </div>
                  <div>
                    <span>{t.swap}</span>
                    <strong>
                      {snapshot?.swapTotal
                        ? gib(snapshot.swapUsed) +
                          " / " +
                          gib(snapshot.swapTotal)
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    <span>{t.total}</span>
                    <strong>
                      {snapshot ? gib(snapshot.memoryTotal) : "—"}
                    </strong>
                  </div>
                </div>
              </article>
            </section>
            <GpuPanel lang={lang} native={native} compact />
            <StoragePanel lang={lang} native={native} compact />
            <section className="panel">
              <div className="panel-title">
                <h2>{t.perCore}</h2>
                <span className="muted">{snapshot?.logicalCores ?? 0} CPU</span>
              </div>
              <div className="core-grid">
                {snapshot?.perCorePercent.map((usage, index) => (
                  <div className="core" key={index}>
                    <div>
                      <span>CPU {index + 1}</span>
                      <strong>{percent(usage).toFixed(0)}%</strong>
                    </div>
                    <div className="meter">
                      <div style={{ width: percent(usage) + "%" }} />
                    </div>
                  </div>
                )) ?? <span className="muted">{t.noHistory}</span>}
              </div>
            </section>
            <section className="panel">
              <div className="panel-title">
                <h2>{t.history}</h2>
                <span className="muted">
                  40 × {interval / 1000} {t.seconds}
                </span>
              </div>
              <div className="chartgrid">
                <div>
                  <div className="chart-label">
                    <span className="legend" />
                    {t.cpu}{" "}
                    <strong>
                      {snapshot
                        ? percent(snapshot.cpuPercent).toFixed(1) + "%"
                        : "—"}
                    </strong>
                  </div>
                  <Spark values={history.cpu} empty={t.noHistory} />
                </div>
                <div className="ram">
                  <div className="chart-label">
                    <span className="legend" />
                    {t.memory}{" "}
                    <strong>{ram === null ? "—" : ram.toFixed(1) + "%"}</strong>
                  </div>
                  <Spark values={history.ram} empty={t.noHistory} />
                </div>
              </div>
            </section>
            <section className="panel">
              <h2>{t.systemInfo}</h2>
              <div className="system-row">
                <Monitor size={20} />
                <span>{t.os}</span>
                <strong>{snapshot?.os ?? "—"}</strong>
              </div>
              <div className="system-row">
                <Clock size={20} />
                <span>{t.uptime}</span>
                <strong>
                  {snapshot
                    ? Math.floor(snapshot.uptimeSeconds / 3600) +
                      " " +
                      t.hours +
                      " " +
                      Math.floor((snapshot.uptimeSeconds % 3600) / 60) +
                      " " +
                      t.minutes
                    : "—"}
                </strong>
              </div>
            </section>
          </>
        )}
        {page === "gpu" && <GpuPanel lang={lang} native={native} />}
        {page === "storage" && <StoragePanel lang={lang} native={native} />}
        {page === "settings" && (
          <section className="panel settings">
            <h2>{t.settings}</h2>
            <label>
              {t.language}
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as Lang)}
              >
                <option value="sk">Slovenčina</option>
                <option value="en">English</option>
              </select>
            </label>
            <label>
              {t.interval}
              <select
                value={interval}
                onChange={(e) => {
                  setHistory({ cpu: [], ram: [] });
                  setIntervalMs(Number(e.target.value));
                }}
              >
                {[1000, 2000, 5000].map((n) => (
                  <option value={n} key={n}>
                    {n / 1000} s
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.mode}
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
              >
                <option value="auto">{t.automatic}</option>
                <option value="manual">{t.manual}</option>
                <option value="off">{t.off}</option>
              </select>
            </label>
          </section>
        )}
        {page === "updates" && (
          <section className="panel updates">
            <h2>{t.version}</h2>
            <div className="value">v{version}</div>
            <p role="status" className="update-status">
              {status === "current" ? (
                <CheckCircle2 size={19} />
              ) : (
                <RefreshCw size={19} />
              )}{" "}
              {t[status]} {status === "available" && available}
            </p>
            {status === "downloading" && (
              <progress value={progress ?? undefined} max={100} />
            )}
            <div className="actions">
              <button
                className="primary"
                disabled={!updaterEnabled || updateBusy}
                onClick={() => void checkUpdate(true)}
              >
                {t.check}
              </button>
              {status === "available" && (
                <button
                  className="primary"
                  onClick={() => void manualInstall()}
                >
                  {t.install}
                </button>
              )}
            </div>
          </section>
        )}
        {page === "about" && (
          <section className="panel">
            <h2>System Monitor v{version}</h2>
            <p>{t.aboutText}</p>
            <p>{t.releaseText}</p>
          </section>
        )}
      </main>
    </div>
  );
}
