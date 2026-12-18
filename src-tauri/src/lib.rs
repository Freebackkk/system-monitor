use serde::Serialize;
use std::sync::Mutex;
use sysinfo::System;
use tauri::State;

struct Monitor(Mutex<System>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    cpu_percent: f32,
    memory_used: u64,
    memory_total: u64,
    cpu_name: String,
    logical_cores: usize,
    os: String,
    uptime_seconds: u64,
}

#[tauri::command]
fn snapshot(state: State<'_, Monitor>) -> Result<Snapshot, String> {
    let mut system = state.0.lock().map_err(|_| "Monitor lock unavailable".to_string())?;
    system.refresh_cpu_usage();
    system.refresh_memory();
    Ok(Snapshot {
        cpu_percent: system.global_cpu_usage(),
        memory_used: system.used_memory(),
        memory_total: system.total_memory(),
        cpu_name: system.cpus().first().map(|cpu| cpu.brand().to_owned()).unwrap_or_default(),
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
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![snapshot])
        .run(tauri::generate_context!())
        .expect("System Monitor failed to start");
}
