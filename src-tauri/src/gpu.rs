use serde::Serialize;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Adapter {
    id: String,
    name: String,
    vendor_id: u32,
    dedicated_total: u64,
    shared_total: u64,
    dedicated_used: Option<u64>,
    shared_used: Option<u64>,
    utilization: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuSnapshot {
    status: &'static str,
    adapters: Vec<Adapter>,
    sample_id: u64,
}

pub struct GpuMonitor(Arc<Mutex<(GpuSnapshot, Instant)>>);

impl GpuMonitor {
    pub fn new() -> Self {
        let state = Arc::new(Mutex::new((
            GpuSnapshot { status: "loading", adapters: vec![], sample_id: 0 },
            Instant::now(),
        )));
        let worker = state.clone();
        let _ = std::thread::Builder::new().name("gpu-monitor".into()).spawn(move || {
            let mut sample_id = 0u64;
            #[cfg(windows)]
            let mut connection = None;
            loop {
                #[cfg(windows)]
                let result = windows_gpu::sample(&mut connection);
                #[cfg(not(windows))]
                let result: Result<Vec<Adapter>, ()> = Err(());
                sample_id = sample_id.wrapping_add(1);
                let snapshot = match result {
                    Ok(adapters) => GpuSnapshot { status: "ready", adapters, sample_id },
                    Err(_) => GpuSnapshot { status: "unavailable", adapters: vec![], sample_id },
                };
                if let Ok(mut guard) = worker.lock() {
                    *guard = (snapshot, Instant::now());
                }
                std::thread::sleep(Duration::from_secs(3));
            }
        });
        Self(state)
    }
}

#[tauri::command]
pub fn gpu_snapshot(state: tauri::State<'_, GpuMonitor>) -> Result<GpuSnapshot, String> {
    let guard = state.0.lock().map_err(|_| "GPU monitor unavailable".to_string())?;
    if guard.1.elapsed() > Duration::from_secs(15) {
        return Ok(GpuSnapshot { status: "stale", adapters: vec![], sample_id: guard.0.sample_id });
    }
    Ok(guard.0.clone())
}

#[cfg(windows)]
mod windows_gpu {
    use super::Adapter;
    use serde::Deserialize;
    use std::collections::HashMap;
    use windows::Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE, DXGI_ERROR_NOT_FOUND,
    };
    use wmi::WMIConnection;

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Engine {
        name: String,
        utilization_percentage: u64,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Memory {
        name: String,
        dedicated_usage: u64,
        shared_usage: u64,
    }
    // Windows counter instances contain a DXGI adapter LUID, physical node and engine.
    fn parts(name: &str) -> Option<(String, u32, Option<u32>)> {
        let fields: Vec<_> = name.split('_').collect();
        let at = fields.iter().position(|v| *v == "luid")?;
        let hex = |v: &str| u32::from_str_radix(v.strip_prefix("0x")?, 16).ok();
        let high = hex(fields.get(at + 1)?)?;
        let low = hex(fields.get(at + 2)?)?;
        let get_number = |key| -> Option<u32> {
            let i = fields.iter().position(|v| *v == key)?;
            fields.get(i + 1)?.parse().ok()
        };
        Some((format!("{high:08x}:{low:08x}"), get_number("phys")?, get_number("eng")))
    }
    fn engine_load(rows: &[Engine]) -> HashMap<String, u64> {
        let mut engines = HashMap::<(String, u32, u32), u64>::new();
        for row in rows {
            if let Some((id, node, Some(engine))) = parts(&row.name) {
                let value = engines.entry((id, node, engine)).or_default();
                *value = value.saturating_add(row.utilization_percentage).min(100);
            }
        }
        let mut loads = HashMap::<String, u64>::new();
        for ((id, _, _), value) in engines {
            let load = loads.entry(id).or_default();
            *load = (*load).max(value);
        }
        loads
    }
    fn memory_usage(rows: &[Memory]) -> HashMap<String, (u64, u64)> {
        let mut nodes = HashMap::<(String, u32), (u64, u64)>::new();
        for row in rows {
            if let Some((id, node, _)) = parts(&row.name) {
                let count = nodes.entry((id, node)).or_default();
                count.0 = count.0.max(row.dedicated_usage);
                count.1 = count.1.max(row.shared_usage);
            }
        }
        let mut result = HashMap::<String, (u64, u64)>::new();
        for ((id, _), (dedicated, shared)) in nodes {
            let total = result.entry(id).or_default();
            total.0 = total.0.saturating_add(dedicated);
            total.1 = total.1.saturating_add(shared);
        }
        result
    }
    fn enumerate() -> windows::core::Result<Vec<Adapter>> {
        let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1()? };
        let mut adapters = Vec::new();
        for index in 0.. {
            let adapter = match unsafe { factory.EnumAdapters1(index) } {
                Ok(adapter) => adapter,
                Err(err) if err.code() == DXGI_ERROR_NOT_FOUND => break,
                Err(err) => return Err(err),
            };
            let desc = unsafe { adapter.GetDesc1()? };
            if desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                continue;
            }
            let name = String::from_utf16_lossy(&desc.Description)
                .trim_end_matches('\0').trim().to_owned();
            let id = format!("{:08x}:{:08x}", desc.AdapterLuid.HighPart as u32, desc.AdapterLuid.LowPart);
            adapters.push(Adapter {
                id, name, vendor_id: desc.VendorId,
                dedicated_total: desc.DedicatedVideoMemory as u64,
                shared_total: desc.SharedSystemMemory as u64,
                dedicated_used: None, shared_used: None, utilization: None,
            });
        }
        Ok(adapters)
    }
    pub fn sample(connection: &mut Option<WMIConnection>) -> Result<Vec<Adapter>, ()> {
        let mut adapters = enumerate().map_err(|_| ())?;
        if adapters.is_empty() { return Ok(adapters); }
        if connection.is_none() {
            *connection = WMIConnection::new().ok();
        }
        if let Some(wmi) = connection.as_ref() {
            let engine_rows: Result<Vec<Engine>, _> = wmi.raw_query(
                "SELECT Name, UtilizationPercentage FROM Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine");
            let mem_rows: Result<Vec<Memory>, _> = wmi.raw_query(
                "SELECT Name, DedicatedUsage, SharedUsage FROM Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory");
            if let Ok(rows) = &engine_rows {
                let loads = engine_load(rows);
                for adapter in &mut adapters {
                    adapter.utilization = loads.get(&adapter.id).copied();
                }
            }
            if let Ok(rows) = &mem_rows {
                let usage = memory_usage(rows);
                for adapter in &mut adapters {
                    if let Some((dedicated, shared)) = usage.get(&adapter.id) {
                        adapter.dedicated_used = Some(*dedicated);
                        adapter.shared_used = Some(*shared);
                    }
                }
            }
            if engine_rows.is_err() && mem_rows.is_err() {
                *connection = None;
            }
        }
        Ok(adapters)
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn aggregates_processes_by_engine_then_takes_busiest_engine() {
            let row = |pid, eng, value| Engine {
                name: format!("pid_{pid}_luid_0x00000000_0x000000ab_phys_0_eng_{eng}_engtype_3D"),
                utilization_percentage: value,
            };
            let loads = engine_load(&[row(1, 0, 40), row(2, 0, 30), row(1, 1, 55)]);
            assert_eq!(loads.get("00000000:000000ab"), Some(&70));
            assert!(parts("unexpected").is_none());
        }
        #[test]
        fn memory_does_not_double_count_nodes() {
            let row = |node, dedicated, shared| Memory {
                name: format!("luid_0x00000000_0x000000ab_phys_{node}"),
                dedicated_usage: dedicated, shared_usage: shared,
            };
            let memory = memory_usage(&[row(0, 100, 40), row(0, 100, 40), row(1, 50, 20)]);
            assert_eq!(memory.get("00000000:000000ab"), Some(&(150, 60)));
        }
    }
}
