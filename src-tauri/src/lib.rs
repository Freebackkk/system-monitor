mod gpu;

use serde::Serialize;
use std::sync::Mutex;
use sysinfo::System;
use tauri::State;

struct Monitor(Mutex<System>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    cpu_percent: f32,
    cpu_frequency_mhz: u64,
    per_core_percent: Vec<f32>,
    memory_used: u64,
    memory_available: u64,
    memory_total: u64,
    swap_used: u64,
    swap_total: u64,
    cpu_name: String,
    physical_cores: Option<usize>,
    logical_cores: usize,
    os: String,
    uptime_seconds: u64,
}

#[tauri::command]
fn snapshot(state: State<'_, Monitor>) -> Result<Snapshot, String> {
    let mut system = state.0.lock().map_err(|_| "Monitor lock unavailable".to_string())?;
    system.refresh_cpu_all();
    system.refresh_memory();
    Ok(Snapshot {
        cpu_percent: system.global_cpu_usage(),
        cpu_frequency_mhz: system
            .cpus()
            .iter()
            .map(|cpu| cpu.frequency())
            .max()
            .unwrap_or_default(),
        per_core_percent: system.cpus().iter().map(|cpu| cpu.cpu_usage()).collect(),
        memory_used: system.used_memory(),
        memory_available: system.available_memory(),
        memory_total: system.total_memory(),
        swap_used: system.used_swap(),
        swap_total: system.total_swap(),
        cpu_name: system.cpus().first().map(|cpu| cpu.brand().to_owned()).unwrap_or_default(),
        physical_cores: System::physical_core_count(),
        logical_cores: system.cpus().len(),
        os: System::long_os_version().unwrap_or_else(|| "Windows".into()),
        uptime_seconds: System::uptime(),
    })
}

pub fn run() {
    let mut system = System::new();
    system.refresh_cpu_all();
    system.refresh_memory();
    tauri::Builder::default()
        .manage(Monitor(Mutex::new(system)))
        .manage(gpu::GpuMonitor::new())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![snapshot, gpu::gpu_snapshot])
        .run(tauri::generate_context!())
        .expect("System Monitor failed to start");
}
