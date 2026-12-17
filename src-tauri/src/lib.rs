use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

const RETENTION: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const QUOTA_BYTES: u64 = 25 * 1024 * 1024;
const MAX_FILES: usize = 120;
const MAX_TAB_BACKUPS: usize = 20;
const MAX_VERSIONS_PER_NOTE: usize = 20;

#[derive(Serialize)]
struct BackupInfo {
    name: String,
    modified: u64,
    size: u64,
}

fn backup_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("backups");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn safe_name(name: &str) -> Result<String, String> {
    let file = Path::new(name)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "nome inválido".to_string())?;
    if file != name || !file.ends_with(".json") || file.contains("..") {
        return Err("nome inválido".to_string());
    }
    Ok(file.to_string())
}

fn list_files(dir: &Path) -> Vec<(PathBuf, u64, u64)> {
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) != Some("json") {
                continue;
            }
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push((path, modified, meta.len()));
        }
    }
    out.sort_by_key(|(_, modified, _)| std::cmp::Reverse(*modified));
    out
}

fn prune(dir: &Path) {
    let now = SystemTime::now();
    let mut files = list_files(dir);
    // 7 dias
    files.retain(|(path, _, _)| {
        let keep = path
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| now.duration_since(t).ok())
            .map(|age| age <= RETENTION)
            .unwrap_or(false);
        if !keep {
            let _ = fs::remove_file(path);
        }
        keep
    });
    // Backups por nota (tab-<id>.json): no máximo 20, um por código de aba.
    let mut tab_files: Vec<(PathBuf, u64, u64)> = files
        .iter()
        .filter(|(p, _, _)| {
            p.file_name()
                .and_then(|s| s.to_str())
                .map(|n| n.starts_with("tab-"))
                .unwrap_or(false)
        })
        .cloned()
        .collect();
    let mut tab_total: u64 = tab_files.iter().map(|(_, _, size)| *size).sum();
    while tab_files.len() > MAX_TAB_BACKUPS || tab_total > QUOTA_BYTES {
        match tab_files.pop() {
            Some((path, _, size)) => {
                tab_total = tab_total.saturating_sub(size);
                let _ = fs::remove_file(&path);
            }
            None => break,
        }
    }
    // Legados (noteplus-<ts>.json): teto antigo de segurança.
    let mut others: Vec<(PathBuf, u64, u64)> = files
        .iter()
        .filter(|(p, _, _)| {
            !p.file_name()
                .and_then(|s| s.to_str())
                .map(|n| n.starts_with("tab-"))
                .unwrap_or(false)
        })
        .cloned()
        .collect();
    while others.len() > MAX_FILES {
        match others.pop() {
            Some((path, _, _)) => {
                let _ = fs::remove_file(&path);
            }
            None => break,
        }
    }
}

#[tauri::command]
fn backup_save(app: AppHandle, content: String) -> Result<String, String> {
    let dir = backup_dir(&app)?;
    prune(&dir);
    // Não grava duplicado idêntico ao backup mais recente.
    let files = list_files(&dir);
    if let Some((latest, _, _)) = files.first() {
        if let Ok(existing) = fs::read_to_string(latest) {
            if existing == content {
                return Ok(latest
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_string());
            }
        }
    }
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let name = format!("noteplus-{now_ms}.json");
    let tmp = dir.join(format!(".tmp-{now_ms}"));
    let target = dir.join(&name);
    fs::write(&tmp, &content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
    prune(&dir);
    Ok(name)
}

#[tauri::command]
fn backup_list(app: AppHandle) -> Result<Vec<BackupInfo>, String> {
    let dir = backup_dir(&app)?;
    prune(&dir);
    Ok(list_files(&dir)
        .into_iter()
        .map(|(path, modified, size)| BackupInfo {
            name: path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string(),
            modified,
            size,
        })
        .filter(|b| !b.name.is_empty())
        .collect())
}

#[tauri::command]
fn backup_read(app: AppHandle, name: String) -> Result<String, String> {
    let dir = backup_dir(&app)?;
    let safe = safe_name(&name)?;
    fs::read_to_string(dir.join(safe)).map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_delete(app: AppHandle, name: String) -> Result<(), String> {
    let dir = backup_dir(&app)?;
    let safe = safe_name(&name)?;
    fs::remove_file(dir.join(safe)).map_err(|e| e.to_string())
}

/// Salva (ou SUBSTITUI) o backup de uma nota: o nome carrega o código único
/// da aba (`tab-<id>.json`), então salvar a mesma nota de novo troca o
/// arquivo antigo em vez de acumular arquivos novos.
#[tauri::command]
fn backup_save_named(app: AppHandle, name: String, content: String) -> Result<String, String> {
    let dir = backup_dir(&app)?;
    let safe = safe_name(&name)?;
    let target = dir.join(&safe);
    if let Ok(existing) = fs::read_to_string(&target) {
        if existing == content {
            prune(&dir);
            return Ok(safe);
        }
    }
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let tmp = dir.join(format!(".tmp-{now_ms}-{safe}"));
    fs::write(&tmp, &content).map_err(|e| e.to_string())?;
    // rename substitui o arquivo da mesma nota (inclusive neste nome fixo).
    if fs::rename(&tmp, &target).is_err() {
        let _ = fs::remove_file(&target);
        fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
    }
    prune(&dir);
    Ok(safe)
}

/* ---------- Versões de notas salvas em arquivo (histórico próprio) ---------- */

fn valid_tab_id(tab_id: &str) -> Result<String, String> {
    if tab_id.is_empty()
        || tab_id.len() > 64
        || !tab_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("código de aba inválido".to_string());
    }
    Ok(tab_id.to_string())
}

fn versions_dir(app: &AppHandle, tab_id: &str) -> Result<PathBuf, String> {
    let id = valid_tab_id(tab_id)?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("noteversions")
        .join(id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn prune_versions(dir: &Path) {
    let mut files = list_files(dir);
    files.retain(|(path, _, _)| {
        let keep = path
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| SystemTime::now().duration_since(t).ok())
            .map(|age| age <= RETENTION)
            .unwrap_or(false);
        if !keep {
            let _ = fs::remove_file(path);
        }
        keep
    });
    while files.len() > MAX_VERSIONS_PER_NOTE {
        match files.pop() {
            Some((path, _, _)) => {
                let _ = fs::remove_file(&path);
            }
            None => break,
        }
    }
}

#[tauri::command]
fn version_save(app: AppHandle, tab_id: String, content: String) -> Result<String, String> {
    let dir = versions_dir(&app, &tab_id)?;
    prune_versions(&dir);
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let name = format!("v{now_ms}.json");
    let tmp = dir.join(format!(".tmp-{now_ms}"));
    let target = dir.join(&name);
    fs::write(&tmp, &content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
    prune_versions(&dir);
    Ok(name)
}

#[tauri::command]
fn version_list(app: AppHandle, tab_id: String) -> Result<Vec<BackupInfo>, String> {
    let dir = versions_dir(&app, &tab_id)?;
    prune_versions(&dir);
    Ok(list_files(&dir)
        .into_iter()
        .map(|(path, modified, size)| BackupInfo {
            name: path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string(),
            modified,
            size,
        })
        .filter(|b| !b.name.is_empty())
        .collect())
}

#[tauri::command]
fn version_read(app: AppHandle, tab_id: String, name: String) -> Result<String, String> {
    let dir = versions_dir(&app, &tab_id)?;
    let safe = safe_name(&name)?;
    fs::read_to_string(dir.join(safe)).map_err(|e| e.to_string())
}

#[tauri::command]
fn version_delete(app: AppHandle, tab_id: String, name: String) -> Result<(), String> {
    let dir = versions_dir(&app, &tab_id)?;
    let safe = safe_name(&name)?;
    let _ = fs::remove_file(dir.join(safe));
    Ok(())
}

/* ---------- Arquivo vinculado (nota salva permanentemente no disco) ---------- */

fn absolute_path(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if !p.is_absolute() {
        return Err("caminho deve ser absoluto".to_string());
    }
    Ok(p)
}

#[tauri::command]
fn file_read(path: String) -> Result<String, String> {
    let p = absolute_path(&path)?;
    fs::read_to_string(p).map_err(|e| e.to_string())
}

#[tauri::command]
fn file_read_bytes(path: String) -> Result<Vec<u8>, String> {
    let p = absolute_path(&path)?;
    fs::read(p).map_err(|e| e.to_string())
}

mod background;

/// Grava a nota numa pasta temporária para ser arrastada para o Explorer. Devolve [arquivo, ícone].
#[tauri::command]
fn drag_temp(name: String, content: String) -> Result<(String, String), String> {
    let dir = std::env::temp_dir().join("noteplus-drag");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // Só o nome do arquivo: nada de subir de pasta.
    let file = dir.join(std::path::Path::new(&name).file_name().ok_or("nome inválido")?);
    let icon = dir.join("icon.png");
    fs::write(&file, content).map_err(|e| e.to_string())?;
    fs::write(&icon, include_bytes!("../icons/32x32.png")).map_err(|e| e.to_string())?;
    Ok((file.to_string_lossy().into_owned(), icon.to_string_lossy().into_owned()))
}

/// Acha a cópia criada pelo arraste: Área de Trabalho, Documentos, Downloads e janelas abertas do Explorer
/// (e um nível de subpastas, para quem solta sobre o ícone de uma pasta).
#[tauri::command]
async fn find_dropped(content: String, ext: String) -> Option<String> {
    let script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; 'Desktop','MyDocuments' | % { [Environment]::GetFolderPath($_) }; \"$env:USERPROFILE\\Downloads\"; (New-Object -ComObject Shell.Application).Windows() | % { $_.Document.Folder.Self.Path }";
    let mut cmd = std::process::Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", script]);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut cmd, 0x0800_0000); // sem janela de console
    let out = cmd.output().ok()?;
    let mut files = Vec::new();
    for dir in String::from_utf8_lossy(&out.stdout).lines() {
        for entry in fs::read_dir(dir.trim()).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.is_dir() {
                files.extend(fs::read_dir(&path).into_iter().flatten().flatten().map(|e| e.path()));
            } else {
                files.push(path);
            }
        }
    }
    files
        .into_iter()
        .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case(&ext)))
        .filter_map(|p| {
            let meta = fs::metadata(&p).ok()?;
            // A cópia herda a data de modificação do temporário, recém-gravado.
            let recent = meta.modified().ok()?.elapsed().ok()?.as_secs() < 600;
            (recent && meta.len() == content.len() as u64 && fs::read(&p).ok()? == content.as_bytes())
                .then(|| (meta.created().ok(), p))
        })
        .max_by_key(|(created, _)| *created)
        .map(|(_, p)| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn file_write(path: String, content: String) -> Result<(), String> {
    let p = absolute_path(&path)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = p.with_extension("noteplus-tmp");
    fs::write(&tmp, &content).map_err(|e| e.to_string())?;
    if fs::rename(&tmp, &p).is_err() {
        let _ = fs::remove_file(&tmp);
        fs::write(&p, &content).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/* ---------- Caminhos locais (pílulas inline / árvore de pastas) ---------- */

/** Resolve `~/...` e relativos a partir da pasta do usuário (USERPROFILE/HOME). */
fn resolve_path(path: &str) -> PathBuf {
    let p = PathBuf::from(path);
    if p.is_absolute() {
        return p;
    }
    let home = std::env::var_os("USERPROFILE")
        .filter(|v| !v.is_empty())
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from);
    let stripped = path
        .strip_prefix("~/")
        .or_else(|| path.strip_prefix("~\\"))
        .unwrap_or(path);
    match home {
        Some(h) => h.join(stripped),
        None => p,
    }
}

#[tauri::command]
fn open_path(path: String) -> Result<bool, String> {
    let p = resolve_path(&path);
    if !p.exists() {
        return Ok(false);
    }
    #[cfg(windows)]
    {
        // Sem `cmd /C start`: o cmd interpretaria `&`, `^` etc. presentes no nome como comandos.
        std::process::Command::new("explorer.exe")
            .arg(p.to_string_lossy().replace('/', "\\"))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(&p).spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open").arg(&p).spawn().map_err(|e| e.to_string())?;
    }
    Ok(true)
}

#[tauri::command]
fn paths_exist(paths: Vec<String>) -> Vec<(String, bool)> {
    paths
        .into_iter()
        .map(|p| {
            let exists = resolve_path(&p).exists();
            (p, exists)
        })
        .collect()
}

#[derive(Serialize)]
struct TreeEntry {
    name: String,
    is_dir: bool,
    children: Vec<TreeEntry>,
    /** Tamanho em bytes: do arquivo, ou soma recursiva dos arquivos dentro (pasta). */
    size: u64,
    /** Nº de arquivos dentro (recursivo); 1 para arquivo comum. */
    files: usize,
}

const TREE_SKIP: &[&str] = &[
    "node_modules", ".git", "target", "__pycache__", "dist", "build", ".next", ".venv", "venv",
    ".cache",
];

fn list_tree_rec(dir: &Path, depth: usize, budget: &mut usize) -> Vec<TreeEntry> {
    if depth == 0 || *budget == 0 {
        return Vec::new();
    }
    let rd = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return Vec::new(),
    };
    let mut items: Vec<(String, bool, PathBuf)> = Vec::new();
    for entry in rd.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if TREE_SKIP.contains(&name.as_str()) {
            continue;
        }
        let is_dir = entry.path().is_dir();
        items.push((name, is_dir, entry.path()));
    }
    items.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.to_lowercase().cmp(&b.0.to_lowercase())));
    let mut out: Vec<TreeEntry> = Vec::new();
    for (name, is_dir, path) in items {
        if *budget == 0 {
            break;
        }
        *budget -= 1;
        if is_dir {
            let children = list_tree_rec(&path, depth - 1, budget);
            let size: u64 = children.iter().map(|c| c.size).sum();
            let files: usize = children.iter().map(|c| c.files).sum();
            out.push(TreeEntry { name, is_dir, children, size, files });
        } else {
            let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            out.push(TreeEntry { name, is_dir, children: Vec::new(), size, files: 1 });
        }
    }
    out
}

#[tauri::command]
fn list_tree(path: String) -> Result<Vec<TreeEntry>, String> {
    let p = resolve_path(&path);
    if !p.is_dir() {
        return Err("não é uma pasta".to_string());
    }
    let mut budget = 300usize;
    // Raiz incluída: nome da pasta com "/" no fim.
    let root_name = p
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| p.to_string_lossy().to_string());
    let children = list_tree_rec(&p, 5, &mut budget);
    let size: u64 = children.iter().map(|c| c.size).sum();
    let files: usize = children.iter().map(|c| c.files).sum();
    Ok(vec![TreeEntry { name: root_name, is_dir: true, children, size, files }])
}

/* ---------- Abrir arquivo de texto via associação do Windows ---------- */

const TEXT_EXTS: &[&str] = &["md", "markdown", "txt", "text", "log"];

/** Primeiro argumento que é um arquivo de texto existente (argv[0] e flags ignorados). */
fn file_arg_from(args: &[String]) -> Option<String> {
    args.iter().skip(1).find_map(|a| {
        let t = a.trim().trim_matches('"');
        if t.starts_with('-') {
            return None;
        }
        let p = PathBuf::from(t);
        let ext = p.extension()?.to_string_lossy().to_lowercase();
        if p.is_file() && TEXT_EXTS.contains(&ext.as_str()) {
            Some(t.to_string())
        } else {
            None
        }
    })
}

/** Arquivo recebido na abertura (associação) ou em segunda instância; consumido uma vez pelo front. */
struct PendingOpen(Mutex<Option<String>>);

#[tauri::command]
fn take_pending_open(state: tauri::State<'_, PendingOpen>) -> Option<String> {
    state.0.lock().ok().and_then(|mut g| g.take())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_open = file_arg_from(&std::env::args().collect::<Vec<_>>());
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(p) = file_arg_from(&argv) {
                if let Some(state) = app.try_state::<PendingOpen>() {
                    if let Ok(mut g) = state.0.lock() {
                        *g = Some(p.clone());
                    }
                }
                let _ = app.emit("noteplus:open-file", p);
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .manage(PendingOpen(Mutex::new(initial_open)))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::Builder::new().args(["--hidden"]).build())
        .on_window_event(background::on_window_event)
        .plugin(tauri_plugin_drag::init())
        .invoke_handler(tauri::generate_handler![
            backup_save,
            backup_save_named,
            backup_list,
            backup_read,
            backup_delete,
            version_save,
            version_list,
            version_read,
            version_delete,
            file_read,
            file_read_bytes,
            file_write,
            open_path,
            paths_exist,
            list_tree,
            take_pending_open,
            drag_temp,
            find_dropped,
            background::set_background,
            background::set_autostart
        ])
        .setup(|app| {
            background::setup(app.handle())?;
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
