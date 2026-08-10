// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Placeholder for future native integration with the receipt printer.
// Plan: either (a) call the Go receipt-printer service over HTTP from the
// frontend, same as any other API call, or (b) bundle the Go printer binary
// as a Tauri sidecar and expose a `print_receipt` command here that shells
// out to it. Wiring goes here once the printer service exists.
#[tauri::command]
fn app_ready() -> &'static str {
    "pos-terminal ready"
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![app_ready])
        .run(tauri::generate_context!())
        .expect("error while running pos-terminal");
}
