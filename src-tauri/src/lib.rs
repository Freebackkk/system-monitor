mod gpu;
mod storage;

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

fn startup_log(message: &str) {
    use std::io::Write;
    if let Some(base) = std::env::var_os("LOCALAPPDATA") {
        let path = std::path::PathBuf::from(base).join("System Monitor");
        if std::fs::create_dir_all(&path).is_ok() {
            if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path.join("startup.log")) {
                let _ = writeln!(file, "{message}");
            }
        }
    }
}

pub fn run() {
    // Diagnostic output remains local; never collect or transmit hardware metrics.
    if let Some(base) = std::env::var_os("LOCALAPPDATA") {
        let _ = std::fs::remove_file(std::path::PathBuf::from(base).join("System Monitor").join("startup.log"));
    }
    let previous_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        startup_log(&format!("Startup/runtime panic: {info}"));
        previous_hook(info);
    }));
    startup_log(concat!("System Monitor ", env!("CARGO_PKG_VERSION"), " starting"));
    let mut system = System::new();
    system.refresh_cpu_all();
    system.refresh_memory();
    let context = tauri::generate_context!();
    // Unsigned CI/dev builds have no updater config or trusted public key.
    // Register the native plugin only when a release config is actually embedded.
    let updater_configured = context.config().plugins.0.contains_key("updater");
    let builder = tauri::Builder::default()
        .manage(Monitor(Mutex::new(system)))
        .manage(gpu::GpuMonitor::new())
        .manage(storage::StorageMonitor::new())
        .invoke_handler(tauri::generate_handler![snapshot, gpu::gpu_snapshot, storage::storage_snapshot]);
    let builder = if updater_configured {
        builder.plugin(tauri_plugin_updater::Builder::new().build())
    } else {
        builder
    };
    builder
        .setup(|_| {
            crate::startup_log("Tauri setup completed");
            Ok(())
        })
        .run(context)
        .expect("System Monitor failed to start");
}
