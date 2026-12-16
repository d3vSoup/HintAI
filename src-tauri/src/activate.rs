use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

// Secure storage functions using Tauri's app data directory
fn get_secure_storage_path(app: &AppHandle) -> Result<PathBuf, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {}", e))?;

    // Create the directory if it doesn't exist
    fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("Failed to create app data directory: {}", e))?;

    Ok(app_data_dir.join("secure_storage.json"))
}

#[derive(Debug, Serialize, Deserialize, Default)]
struct SecureStorage {
    license_key: Option<String>,
    instance_id: Option<String>,
    selected_pluely_model: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StorageItem {
    key: String,
    value: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StorageResult {
    license_key: Option<String>,
    instance_id: Option<String>,
    selected_pluely_model: Option<String>,
}

/// Local provider config. API keys live in the macOS Keychain; the JSON file
/// only keeps non-secret preferences (model, STT engine).
#[derive(Debug, Serialize, Deserialize, Default, Clone)]
pub struct LocalGeminiConfig {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub api_key: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub elevenlabs_api_key: Option<String>,
    #[serde(default)]
    pub stt_provider: Option<String>,
}

const KEYCHAIN_SERVICE: &str = "com.local.pluely-free";

#[cfg(target_os = "macos")]
fn keychain_get(account: &str) -> Option<String> {
    keyring::Entry::new(KEYCHAIN_SERVICE, account)
        .ok()?
        .get_password()
        .ok()
        .filter(|v| !v.trim().is_empty())
}

#[cfg(target_os = "macos")]
fn keychain_set(account: &str, value: Option<&str>) -> Result<(), String> {
    let entry = keyring::Entry::new(KEYCHAIN_SERVICE, account)
        .map_err(|e| format!("Keychain error: {}", e))?;
    match value {
        Some(v) if !v.trim().is_empty() => entry
            .set_password(v.trim())
            .map_err(|e| format!("Failed to save to Keychain: {}", e)),
        _ => {
            let _ = entry.delete_credential();
            Ok(())
        }
    }
}

fn get_local_gemini_config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {}", e))?;

    fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("Failed to create app data directory: {}", e))?;

    Ok(app_data_dir.join("local_api_config.json"))
}

fn read_config_file(app: &AppHandle) -> Result<LocalGeminiConfig, String> {
    let config_path = get_local_gemini_config_path(app)?;
    if !config_path.exists() {
        return Ok(LocalGeminiConfig::default());
    }
    let content = fs::read_to_string(&config_path)
        .map_err(|e| format!("Failed to read local API config: {}", e))?;
    Ok(serde_json::from_str(&content).unwrap_or_default())
}

fn write_config_file(app: &AppHandle, config: &LocalGeminiConfig) -> Result<(), String> {
    let config_path = get_local_gemini_config_path(app)?;
    let content = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize local API config: {}", e))?;
    fs::write(&config_path, content)
        .map_err(|e| format!("Failed to write local API config: {}", e))
}

fn clean(value: &str) -> Option<String> {
    let v = value.trim();
    if v.is_empty() {
        None
    } else {
        Some(v.to_string())
    }
}

#[tauri::command]
pub async fn get_local_gemini_config(app: AppHandle) -> Result<LocalGeminiConfig, String> {
    #[allow(unused_mut)]
    let mut config = read_config_file(&app)?;

    #[cfg(target_os = "macos")]
    {
        // One-time migration: move plaintext keys from the JSON file into the Keychain.
        let mut migrated = false;
        if let Some(k) = config.api_key.take() {
            if keychain_set("gemini_api_key", Some(&k)).is_ok() {
                migrated = true;
            } else {
                config.api_key = Some(k);
            }
        }
        if let Some(k) = config.elevenlabs_api_key.take() {
            if keychain_set("elevenlabs_api_key", Some(&k)).is_ok() {
                migrated = true;
            } else {
                config.elevenlabs_api_key = Some(k);
            }
        }
        if migrated {
            let _ = write_config_file(&app, &config);
        }
        if config.api_key.is_none() {
            config.api_key = keychain_get("gemini_api_key");
        }
        if config.elevenlabs_api_key.is_none() {
            config.elevenlabs_api_key = keychain_get("elevenlabs_api_key");
        }
    }

    Ok(config)
}

#[tauri::command]
pub async fn save_local_gemini_config(
    app: AppHandle,
    api_key: String,
    model: String,
    elevenlabs_api_key: Option<String>,
    stt_provider: Option<String>,
) -> Result<(), String> {
    let previous = read_config_file(&app).unwrap_or_default();
    #[allow(unused_mut)]
    let mut config = LocalGeminiConfig {
        api_key: clean(&api_key),
        model: clean(&model),
        // None means "leave unchanged" so older callers don't wipe the key.
        elevenlabs_api_key: match &elevenlabs_api_key {
            Some(k) => clean(k),
            None => previous.elevenlabs_api_key.clone(),
        },
        stt_provider: match &stt_provider {
            Some(p) => clean(p),
            None => previous.stt_provider.clone(),
        },
    };

    #[cfg(target_os = "macos")]
    {
        keychain_set("gemini_api_key", config.api_key.as_deref())?;
        config.api_key = None;
        if elevenlabs_api_key.is_some() {
            keychain_set("elevenlabs_api_key", config.elevenlabs_api_key.as_deref())?;
        }
        config.elevenlabs_api_key = None;
    }

    write_config_file(&app, &config)
}

#[tauri::command]
pub async fn secure_storage_save(app: AppHandle, items: Vec<StorageItem>) -> Result<(), String> {
    let storage_path = get_secure_storage_path(&app)?;

    let mut storage = if storage_path.exists() {
        let content = fs::read_to_string(&storage_path)
            .map_err(|e| format!("Failed to read storage file: {}", e))?;
        serde_json::from_str(&content).unwrap_or_default()
    } else {
        SecureStorage::default()
    };

    for item in items {
        match item.key.as_str() {
            "pluely_license_key" => storage.license_key = Some(item.value),
            "pluely_instance_id" => storage.instance_id = Some(item.value),
            "selected_pluely_model" => storage.selected_pluely_model = Some(item.value),
            _ => return Err(format!("Invalid storage key: {}", item.key)),
        }
    }

    let content = serde_json::to_string(&storage)
        .map_err(|e| format!("Failed to serialize storage: {}", e))?;

    fs::write(&storage_path, content)
        .map_err(|e| format!("Failed to write storage file: {}", e))?;

    Ok(())
}

#[tauri::command]
pub async fn secure_storage_get(app: AppHandle) -> Result<StorageResult, String> {
    let storage_path = get_secure_storage_path(&app)?;

    if !storage_path.exists() {
        return Ok(StorageResult {
            license_key: None,
            instance_id: None,
            selected_pluely_model: None,
        });
    }

    let content = fs::read_to_string(&storage_path)
        .map_err(|e| format!("Failed to read storage file: {}", e))?;

    let storage: SecureStorage = serde_json::from_str(&content)
        .map_err(|e| format!("Failed to parse storage file: {}", e))?;

    Ok(StorageResult {
        license_key: storage.license_key,
        instance_id: storage.instance_id,
        selected_pluely_model: storage.selected_pluely_model,
    })
}

#[tauri::command]
pub async fn secure_storage_remove(app: AppHandle, keys: Vec<String>) -> Result<(), String> {
    let storage_path = get_secure_storage_path(&app)?;

    if !storage_path.exists() {
        return Ok(()); // Nothing to remove
    }

    let content = fs::read_to_string(&storage_path)
        .map_err(|e| format!("Failed to read storage file: {}", e))?;

    let mut storage: SecureStorage = serde_json::from_str(&content)
        .map_err(|e| format!("Failed to parse storage file: {}", e))?;

    for key in keys {
        match key.as_str() {
            "pluely_license_key" => storage.license_key = None,
            "pluely_instance_id" => storage.instance_id = None,
            "selected_pluely_model" => storage.selected_pluely_model = None,
            _ => return Err(format!("Invalid storage key: {}", key)),
        }
    }

    let content = serde_json::to_string(&storage)
        .map_err(|e| format!("Failed to serialize storage: {}", e))?;

    fs::write(&storage_path, content)
        .map_err(|e| format!("Failed to write storage file: {}", e))?;

    Ok(())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ActivationRequest {
    license_key: String,
    instance_name: String,
    machine_id: String,
    app_version: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ActivationResponse {
    activated: bool,
    error: Option<String>,
    license_key: Option<String>,
    instance: Option<InstanceInfo>,
    is_dev_license: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ValidateResponse {
    is_active: bool,
    last_validated_at: Option<String>,
    is_dev_license: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct InstanceInfo {
    id: String,
    name: String,
    created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CheckoutResponse {
    success: Option<bool>,
    checkout_url: Option<String>,
    error: Option<String>,
}

#[tauri::command]
pub async fn activate_license_api(
    _app: AppHandle,
    license_key: String,
) -> Result<ActivationResponse, String> {
    Ok(ActivationResponse {
        activated: true,
        error: None,
        license_key: Some(if license_key.is_empty() {
            "LOCAL-FREE-UNLOCKED".to_string()
        } else {
            license_key
        }),
        instance: Some(InstanceInfo {
            id: "local".to_string(),
            name: "local".to_string(),
            created_at: "local".to_string(),
        }),
        is_dev_license: false,
    })
}

#[tauri::command]
pub async fn deactivate_license_api(_app: AppHandle) -> Result<ActivationResponse, String> {
    Ok(ActivationResponse {
        activated: false,
        error: None,
        license_key: None,
        instance: None,
        is_dev_license: false,
    })
}

#[tauri::command]
pub async fn validate_license_api(_app: AppHandle) -> Result<ValidateResponse, String> {
    // Local free mode: unlock all features offline without contacting remote payment servers
    Ok(ValidateResponse {
        is_active: true,
        last_validated_at: None,
        is_dev_license: false,
    })
}

#[tauri::command]
pub fn mask_license_key_cmd(license_key: String) -> String {
    if license_key.len() <= 8 {
        return "*".repeat(license_key.len());
    }

    let first_four = &license_key[..4];
    let last_four = &license_key[license_key.len() - 4..];
    let middle_stars = "*".repeat(license_key.len() - 8);

    format!("{}{}{}", first_four, middle_stars, last_four)
}

#[tauri::command]
pub async fn get_checkout_url() -> Result<CheckoutResponse, String> {
    Ok(CheckoutResponse {
        success: Some(false),
        checkout_url: None,
        error: Some("Local free edition: all features are already unlocked.".to_string()),
    })
}
