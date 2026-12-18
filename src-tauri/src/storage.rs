use serde::Serialize;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Volume {
    drive: String,
    label: Option<String>,
    file_system: Option<String>,
    removable: bool,
    total_bytes: Option<u64>,
    free_bytes: Option<u64>,
    read_bytes_per_second: Option<u64>,
    write_bytes_per_second: Option<u64>,
    active_percent: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageSnapshot {
    status: &'static str,
    volumes: Vec<Volume>,
    sample_id: u64,
}

pub struct StorageMonitor(Arc<Mutex<(StorageSnapshot, Instant)>>);

impl StorageMonitor {
    pub fn new() -> Self {
        let state = Arc::new(Mutex::new((
            StorageSnapshot { status: "loading", volumes: vec![], sample_id: 0 },
            Instant::now(),
        )));
        let worker = state.clone();
        let _ = std::thread::Builder::new().name("storage-monitor".into()).spawn(move || {
            let mut sample_id = 0u64;
            #[cfg(windows)]
            let mut connection = None;
            loop {
                #[cfg(windows)]
                let result = windows_storage::sample(&mut connection);
                #[cfg(not(windows))]
                let result: Result<Vec<Volume>, ()> = Err(());
                sample_id = sample_id.wrapping_add(1);
                let snapshot = match result {
                    Ok(volumes) => StorageSnapshot { status: "ready", volumes, sample_id },
                    Err(_) => StorageSnapshot { status: "unavailable", volumes: vec![], sample_id },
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
pub fn storage_snapshot(state: tauri::State<'_, StorageMonitor>) -> Result<StorageSnapshot, String> {
    let guard = state.0.lock().map_err(|_| "Storage monitor unavailable".to_string())?;
    if guard.1.elapsed() > Duration::from_secs(15) {
        return Ok(StorageSnapshot { status: "stale", volumes: vec![], sample_id: guard.0.sample_id });
    }
    Ok(guard.0.clone())
}

#[cfg(windows)]
mod windows_storage {
    use super::*;
    use serde::Deserialize;
    use std::collections::HashMap;
    use wmi::WMIConnection;

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct LogicalDisk {
        #[serde(rename = "DeviceID")]
        device_id: String,
        drive_type: u32,
        volume_name: Option<String>,
        file_system: Option<String>,
        size: Option<u64>,
        free_space: Option<u64>,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Counter {
        name: String,
        #[serde(rename = "DiskReadBytesPersec")]
        read: Option<u64>,
        #[serde(rename = "DiskWriteBytesPersec")]
        write: Option<u64>,
        percent_idle_time: Option<u64>,
    }

    fn drive_key(name: &str) -> Option<String> {
        let trimmed = name.trim().trim_end_matches('\\');
        let bytes = trimmed.as_bytes();
        if bytes.len() == 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
            Some(trimmed.to_ascii_uppercase())
        } else {
            None
        }
    }

    fn combine(disks: Vec<LogicalDisk>, counters: Vec<Counter>) -> Vec<Volume> {
        // Only exact volume-letter matches; never assign _Total or a physical
        // disk's activity to every partition of that disk.
        let mut by_drive = HashMap::new();
        for counter in counters {
            if let Some(key) = drive_key(&counter.name) {
                by_drive.insert(key, counter);
            }
        }
        let mut volumes = Vec::new();
        for disk in disks {
            if !matches!(disk.drive_type, 2 | 3) { continue; }
            let Some(drive) = drive_key(&disk.device_id) else { continue; };
            let counter = by_drive.get(&drive);
            let total_bytes = disk.size.filter(|v| *v > 0);
            let free_bytes = disk.free_space.filter(|free| total_bytes.is_some_and(|total| *free <= total));
            volumes.push(Volume {
                drive,
                label: disk.volume_name.filter(|v| !v.trim().is_empty()),
                file_system: disk.file_system.filter(|v| !v.trim().is_empty()),
                removable: disk.drive_type == 2,
                total_bytes,
                free_bytes,
                read_bytes_per_second: counter.and_then(|c| c.read),
                write_bytes_per_second: counter.and_then(|c| c.write),
                active_percent: counter.and_then(|c| c.percent_idle_time).and_then(|idle| 100u64.checked_sub(idle)),
            });
        }
        volumes.sort_by(|a, b| a.drive.cmp(&b.drive));
        volumes
    }

    pub fn sample(connection: &mut Option<WMIConnection>) -> Result<Vec<Volume>, ()> {
        if connection.is_none() {
            *connection = WMIConnection::new().ok();
        }
        let Some(wmi) = connection.as_ref() else { return Err(()); };
        let disks: Result<Vec<LogicalDisk>, _> = wmi.raw_query(
            "SELECT DeviceID, DriveType, VolumeName, FileSystem, Size, FreeSpace FROM Win32_LogicalDisk WHERE DriveType = 2 OR DriveType = 3");
        let counters: Result<Vec<Counter>, _> = wmi.raw_query(
            "SELECT Name, DiskReadBytesPersec, DiskWriteBytesPersec, PercentIdleTime FROM Win32_PerfFormattedData_PerfDisk_LogicalDisk");
        match disks {
            Ok(disks) => Ok(combine(disks, counters.unwrap_or_default())),
            Err(_) => { *connection = None; Err(()) }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        fn disk(drive: &str, kind: u32) -> LogicalDisk {
            LogicalDisk { device_id: drive.into(), drive_type: kind, volume_name: None, file_system: Some("NTFS".into()), size: Some(100), free_space: Some(25) }
        }
        fn counter(drive: &str, read: u64, idle: u64) -> Counter {
            Counter { name: drive.into(), read: Some(read), write: Some(0), percent_idle_time: Some(idle) }
        }
        #[test]
        fn matches_exact_volume_and_preserves_real_zero() {
            let result = combine(vec![disk("C:", 3), disk("D:", 2), disk("Z:", 4)],
                vec![counter("c:", 0, 100), counter("_Total", 999, 0), counter("0 C: D:", 100, 30)]);
            assert_eq!(result.len(), 2);
            assert_eq!(result[0].read_bytes_per_second, Some(0));
            assert_eq!(result[0].active_percent, Some(0));
            assert_eq!(result[1].read_bytes_per_second, None);
            assert!(result[1].removable);
        }
        #[test]
        fn rejects_invalid_capacity_and_idle_percent() {
            let mut d = disk("C:", 3);
            d.free_space = Some(101);
            let result = combine(vec![d], vec![counter("C:", 100, 120)]);
            assert_eq!(result[0].free_bytes, None);
            assert_eq!(result[0].active_percent, None);
        }
    }
}
