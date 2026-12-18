# Changelog

## 0.4.0
- Added local and removable Windows logical volume detection, capacity, free/used space and file system.
- Added read/write throughput and active time from Windows performance counters, per-volume transfer history, high-usage capacity warning, dashboard cards and bilingual Storage page.
- Added tests for exact drive matching, missing counters and invalid capacity/activity.
- Physical device identification and SMART are pending.

## 0.3.1
- Fixed registration of the native updater in unsigned builds without release configuration.
- Added local startup diagnostics and a Windows CI startup smoke test.

## 0.3.0
- Added hardware graphics adapter enumeration with DXGI and vendor identification.
- Added per-adapter GPU utilization using the busiest engine, and dedicated/shared graphics memory through Windows WMI performance counters.
- Added bilingual graphics page, overview cards and GPU utilization history.
- Isolated GPU sampling from UI/CPU sampling; unavailable and stale readings are explicit.
- Added native aggregation tests to Windows CI. GPU temperature and clock sensors remain pending.

## 0.2.0
- Added live per-core CPU utilization and maximum reported CPU frequency.
- Added physical and logical core counts.
- Added available memory and swap usage.
- Extended the bilingual dashboard while keeping missing values explicit.
- Automatic updates remain disabled until signing keys are configured.

## 0.1.0
- Initial Tauri desktop foundation and modern bilingual (SK/EN) interface.
- CPU and RAM usage dashboard, short in-memory sampling history, OS and uptime.
- Persistent language, sampling and update preferences.
- Signed update pipeline and in-app automatic/manual checks.
- GitHub CI and release validation. Windows installer and end-to-end update validation pending first configured release.
