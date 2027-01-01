use anyhow::{ensure, Context, Result};
use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use bytes::Bytes;
use cq_schema::{
    validate_pack, AtlasTopology, BootstrapPayload, PackManifest, PackSummary, QuestCurriculum,
    SymbolIndex, SymbolRecord, SymbolShard,
};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    env, fs,
    io::{Cursor, Read, Write},
    net::SocketAddr,
    path::{Path, PathBuf},
    process::Command,
    sync::{Arc, RwLock},
    time::{Duration, Instant},
};

/// Pre-serialized and pre-gzipped immutable payload for zero-copy `< 0.1ms` HTTP responses.
#[derive(Clone)]
struct PrecompressedBlob {
    raw: Bytes,
    gzip: Bytes,
    etag: String,
    content_type: &'static str,
}

impl PrecompressedBlob {
    fn from_bytes(data: Vec<u8>, content_type: &'static str, custom_etag: Option<String>) -> Self {
        let etag = custom_etag.unwrap_or_else(|| {
            let h = blake3::hash(&data).to_hex();
            format!("\"{}\"", &h.as_str()[0..16])
        });
        let mut enc = GzEncoder::new(Vec::new(), Compression::best());
        let _ = enc.write_all(&data);
        let gz = enc.finish().unwrap_or_else(|_| data.clone());
        Self {
            raw: Bytes::from(data),
            gzip: Bytes::from(gz),
            etag,
            content_type,
        }
    }

    fn respond(&self, req_headers: &HeaderMap, cache_control: &'static str) -> Response {
        if let Some(inm) = req_headers.get(header::IF_NONE_MATCH) {
            if let Ok(s) = inm.to_str() {
                if s.split(',').any(|tok| tok.trim() == self.etag) {
                    let mut resp = StatusCode::NOT_MODIFIED.into_response();
                    let h = resp.headers_mut();
                    h.insert(header::ETAG, HeaderValue::from_str(&self.etag).unwrap());
                    h.insert(header::CACHE_CONTROL, HeaderValue::from_static(cache_control));
                    return resp;
                }
            }
        }

        let accepts_gzip = req_headers
            .get(header::ACCEPT_ENCODING)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.contains("gzip"))
            .unwrap_or(false);

        let (body_bytes, is_gz) = if accepts_gzip && self.gzip.len() < self.raw.len() {
            (self.gzip.clone(), true)
        } else {
            (self.raw.clone(), false)
        };

        let mut resp = Response::new(Body::from(body_bytes));
        let h = resp.headers_mut();
        h.insert(header::CONTENT_TYPE, HeaderValue::from_static(self.content_type));
        h.insert(header::ETAG, HeaderValue::from_str(&self.etag).unwrap());
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static(cache_control));
        h.insert(header::VARY, HeaderValue::from_static("Accept-Encoding"));
        if is_gz {
            h.insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
        }
        resp
    }
}

struct LoadedPack {
    summary: PackSummary,
    bootstrap: PrecompressedBlob,
    shards: BTreeMap<String, PrecompressedBlob>,
}

#[derive(Clone)]
#[allow(dead_code)]
struct BranchRef {
    slug: String,
    branch: String,
    commit_sha: String,
    source: BranchSource,
}

#[derive(Clone)]
enum BranchSource {
    LocalDir(PathBuf),
    LocalGit(PathBuf),
    GitHubRepo(String),
}

struct DiscoveryCache {
    refs: BTreeMap<String, BranchRef>,
    github_etag: Option<String>,
    last_refresh: Option<Instant>,
}

struct AppState {
    git_repo_dir: Option<PathBuf>,
    packs_dir: Option<PathBuf>,
    github_repo: String,
    refresh_ttl: Duration,
    discovery: RwLock<DiscoveryCache>,
    packs_by_sha: RwLock<HashMap<String, Arc<LoadedPack>>>,
    static_assets: HashMap<&'static str, PrecompressedBlob>,
}

#[derive(Serialize)]
struct PacksListResponse {
    default_pack: Option<String>,
    packs: Vec<PackSummary>,
}

#[derive(Deserialize)]
struct ShardQuery {
    rev: Option<String>,
}

#[derive(Deserialize)]
struct GitHubRefItem {
    #[serde(rename = "ref")]
    ref_name: String,
    object: GitHubRefObj,
}

#[derive(Deserialize)]
struct GitHubRefObj {
    sha: String,
}

fn assemble_loaded_pack(
    commit_sha: &str,
    files: &BTreeMap<String, Vec<u8>>,
) -> Result<Arc<LoadedPack>> {
    let read_str = |rel: &str| -> Result<&str> {
        let bytes = files
            .get(rel)
            .with_context(|| format!("pack archive missing '{}'", rel))?;
        std::str::from_utf8(bytes).with_context(|| format!("invalid UTF-8 in '{}'", rel))
    };

    let manifest: PackManifest = serde_json::from_str(read_str("pack.manifest.json")?)?;
    let quest: QuestCurriculum = serde_json::from_str(read_str("curriculum/quest.json")?)?;
    let atlas: AtlasTopology = serde_json::from_str(read_str("topology/atlas.json")?)?;
    let index: SymbolIndex = serde_json::from_str(read_str("symbols/index.json")?)?;

    let mut shards_parsed: BTreeMap<String, SymbolShard> = BTreeMap::new();
    let mut shards_blobs: BTreeMap<String, PrecompressedBlob> = BTreeMap::new();
    for sid in manifest.shard_hashes.keys() {
        let rel = format!("symbols/shards/{}.json", sid);
        let raw_bytes = files
            .get(&rel)
            .with_context(|| format!("missing shard '{}'", rel))?
            .clone();
        let parsed: SymbolShard = serde_json::from_slice(&raw_bytes)?;
        let etag = format!("\"{}-{}\"", &commit_sha[..commit_sha.len().min(12)], sid);
        shards_blobs.insert(
            sid.clone(),
            PrecompressedBlob::from_bytes(raw_bytes, "application/json; charset=utf-8", Some(etag)),
        );
        shards_parsed.insert(sid.clone(), parsed);
    }

    validate_pack(&manifest, &quest, &atlas, &index, &shards_parsed)?;

    // Preload all symbols directly in BootstrapPayload for <= 300-symbol packs (~20KB gzipped)
    // so multi-hop call-stack drawer traversal is 0ms and 0 extra XHRs; fall back to entry-only for huge packs.
    let preload_all = index.entries.len() <= 300;
    let mut needed_ids: BTreeSet<&str> = BTreeSet::new();
    if !preload_all {
        for ch in &quest.chapters {
            needed_ids.insert(ch.primary_symbol.as_str());
            needed_ids.insert(ch.explain_symbol.as_str());
        }
        for r in &quest.rumors {
            needed_ids.insert(r.symbol_id.as_str());
        }
        for n in &atlas.nodes {
            needed_ids.insert(n.symbol_id.as_str());
        }
    }

    let mut preload_symbols: BTreeMap<String, SymbolRecord> = BTreeMap::new();
    for sh in shards_parsed.values() {
        for (id, rec) in &sh.symbols {
            if preload_all || needed_ids.contains(id.as_str()) {
                preload_symbols.insert(id.clone(), rec.clone());
            }
        }
    }

    let summary = PackSummary {
        pack_slug: manifest.pack_slug.clone(),
        branch: manifest.branch.clone(),
        commit_sha: commit_sha.to_string(),
        title: manifest.title.clone(),
        tagline: manifest.tagline.clone(),
        language: manifest.language.clone(),
        upstream_repo: manifest.upstream.repo.clone(),
        upstream_tag: manifest.upstream.tag.clone(),
        chapter_count: manifest.stats.chapter_count,
    };

    let bootstrap_obj = BootstrapPayload {
        commit_sha: commit_sha.to_string(),
        manifest,
        quest,
        atlas,
        index,
        preload_symbols,
    };
    let bootstrap_bytes = serde_json::to_vec(&bootstrap_obj)?;
    let boot_etag = format!("\"boot-{}\"", &commit_sha[..commit_sha.len().min(16)]);
    let bootstrap = PrecompressedBlob::from_bytes(
        bootstrap_bytes,
        "application/json; charset=utf-8",
        Some(boot_etag),
    );

    Ok(Arc::new(LoadedPack {
        summary,
        bootstrap,
        shards: shards_blobs,
    }))
}

fn unpack_tar_files<R: Read>(reader: R, strip_top_dir: bool) -> Result<BTreeMap<String, Vec<u8>>> {
    let mut archive = tar::Archive::new(reader);
    let mut out = BTreeMap::new();
    for entry in archive.entries()? {
        let mut entry = entry?;
        if !entry.header().entry_type().is_file() {
            continue;
        }
        let raw_path = entry.path()?.to_string_lossy().replace('\\', "/");
        let clean_path = if strip_top_dir {
            match raw_path.find('/') {
                Some(idx) => raw_path[(idx + 1)..].to_string(),
                None => raw_path,
            }
        } else {
            raw_path
        };
        if clean_path.is_empty() {
            continue;
        }
        let mut buf = Vec::new();
        entry.read_to_end(&mut buf)?;
        out.insert(clean_path, buf);
    }
    Ok(out)
}

fn read_dir_files_recursive(base: &Path, cur: &Path, out: &mut BTreeMap<String, Vec<u8>>) -> Result<()> {
    for entry in fs::read_dir(cur)? {
        let entry = entry?;
        let path = entry.path();
        if entry.file_type()?.is_dir() {
            read_dir_files_recursive(base, &path, out)?;
        } else if let Ok(rel) = path.strip_prefix(base) {
            let key = rel.to_string_lossy().replace('\\', "/");
            out.insert(key, fs::read(&path)?);
        }
    }
    Ok(())
}

impl AppState {
    fn discover_branches(&self, force: bool) -> BTreeMap<String, BranchRef> {
        if !force {
            let guard = self.discovery.read().unwrap();
            if let Some(ts) = guard.last_refresh {
                if ts.elapsed() < self.refresh_ttl && !guard.refs.is_empty() {
                    return guard.refs.clone();
                }
            }
        }

        let mut merged: BTreeMap<String, BranchRef> = BTreeMap::new();

        // 1. Pre-staged directory packs (`--packs-dir` or `./packs`)
        if let Some(dir) = &self.packs_dir {
            if dir.is_dir() {
                if let Ok(entries) = fs::read_dir(dir) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        let manifest_path = p.join("pack.manifest.json");
                        if manifest_path.is_file() {
                            if let Ok(raw) = fs::read(&manifest_path) {
                                if let Ok(m) = serde_json::from_slice::<PackManifest>(&raw) {
                                    let sha = blake3::hash(&raw).to_hex().as_str()[0..12].to_string();
                                    merged.insert(
                                        m.pack_slug.clone(),
                                        BranchRef {
                                            slug: m.pack_slug,
                                            branch: m.branch,
                                            commit_sha: format!("dir-{}", sha),
                                            source: BranchSource::LocalDir(p),
                                        },
                                    );
                                }
                            }
                        }
                    }
                }
            }
        }

        // 2. Local Git repository orphan branches (`refs/heads/pack/*` & `refs/remotes/origin/pack/*`)
        if let Some(git_dir) = &self.git_repo_dir {
            if let Ok(out) = Command::new("git")
                .arg("-C")
                .arg(git_dir)
                .args([
                    "for-each-ref",
                    "--format=%(refname) %(objectname)",
                    "refs/remotes/origin/pack/",
                    "refs/heads/pack/",
                ])
                .output()
            {
                if out.status.success() {
                    let stdout = String::from_utf8_lossy(&out.stdout);
                    for line in stdout.lines() {
                        let mut parts = line.split_whitespace();
                        let (Some(full_ref), Some(sha)) = (parts.next(), parts.next()) else {
                            continue;
                        };
                        let slug = if let Some(s) = full_ref.strip_prefix("refs/heads/pack/") {
                            s
                        } else if let Some(s) = full_ref.strip_prefix("refs/remotes/origin/pack/") {
                            s
                        } else {
                            continue;
                        };
                        // Local `refs/heads/pack/*` is processed second and wins over `remotes/origin/pack/*`
                        merged.insert(
                            slug.to_string(),
                            BranchRef {
                                slug: slug.to_string(),
                                branch: format!("pack/{}", slug),
                                commit_sha: sha.to_string(),
                                source: BranchSource::LocalGit(git_dir.clone()),
                            },
                        );
                    }
                }
            }
        }

        // 3. Remote GitHub repository `pack/*` orphan branches (used in cloud / when local git lacks a branch)
        if merged.is_empty() || self.git_repo_dir.is_none() {
            let prev_etag = self.discovery.read().unwrap().github_etag.clone();
            let url = format!(
                "https://api.github.com/repos/{}/git/matching-refs/heads/pack/",
                self.github_repo
            );
            let mut req = ureq::get(&url)
                .set("User-Agent", "CodeQuest-Server/1.0")
                .set("Accept", "application/vnd.github+json")
                .timeout(Duration::from_secs(6));
            if let Ok(tok) = env::var("GITHUB_TOKEN") {
                if !tok.is_empty() {
                    req = req.set("Authorization", &format!("Bearer {}", tok));
                }
            }
            if !force {
                if let Some(et) = &prev_etag {
                    req = req.set("If-None-Match", et);
                }
            }

            match req.call() {
                Ok(resp) if resp.status() == 304 => {
                    let mut guard = self.discovery.write().unwrap();
                    guard.last_refresh = Some(Instant::now());
                    for (k, v) in &guard.refs {
                        merged.entry(k.clone()).or_insert_with(|| v.clone());
                    }
                    return merged;
                }
                Ok(resp) if resp.status() == 200 => {
                    let new_etag = resp.header("etag").map(|s| s.to_string());
                    if let Ok(body) = resp.into_string() {
                        if let Ok(items) = serde_json::from_str::<Vec<GitHubRefItem>>(&body) {
                            for item in items {
                                if let Some(slug) = item.ref_name.strip_prefix("refs/heads/pack/") {
                                    merged.insert(
                                        slug.to_string(),
                                        BranchRef {
                                            slug: slug.to_string(),
                                            branch: format!("pack/{}", slug),
                                            commit_sha: item.object.sha,
                                            source: BranchSource::GitHubRepo(self.github_repo.clone()),
                                        },
                                    );
                                }
                            }
                            let mut guard = self.discovery.write().unwrap();
                            guard.github_etag = new_etag;
                        }
                    }
                }
                _ => {
                    // Preserve any previously discovered GitHub refs on transient network failure
                    let guard = self.discovery.read().unwrap();
                    for (k, v) in &guard.refs {
                        merged.entry(k.clone()).or_insert_with(|| v.clone());
                    }
                }
            }
        }

        let mut guard = self.discovery.write().unwrap();
        guard.refs = merged.clone();
        guard.last_refresh = Some(Instant::now());
        merged
    }

    fn load_pack(&self, bref: &BranchRef) -> Result<Arc<LoadedPack>> {
        if let Some(hit) = self.packs_by_sha.read().unwrap().get(&bref.commit_sha) {
            return Ok(hit.clone());
        }

        let files = match &bref.source {
            BranchSource::LocalDir(dir) => {
                let mut map = BTreeMap::new();
                read_dir_files_recursive(dir, dir, &mut map)?;
                map
            }
            BranchSource::LocalGit(git_dir) => {
                let out = Command::new("git")
                    .arg("-C")
                    .arg(git_dir)
                    .args(["archive", "--format=tar", &bref.commit_sha])
                    .output()
                    .context("failed to run git archive")?;
                ensure!(
                    out.status.success(),
                    "git archive failed: {}",
                    String::from_utf8_lossy(&out.stderr)
                );
                unpack_tar_files(Cursor::new(out.stdout), false)?
            }
            BranchSource::GitHubRepo(repo) => {
                let tarball_url = format!(
                    "https://codeload.github.com/{}/tar.gz/{}",
                    repo, bref.commit_sha
                );
                let mut req = ureq::get(&tarball_url)
                    .set("User-Agent", "CodeQuest-Server/1.0")
                    .timeout(Duration::from_secs(12));
                if let Ok(tok) = env::var("GITHUB_TOKEN") {
                    if !tok.is_empty() {
                        req = req.set("Authorization", &format!("Bearer {}", tok));
                    }
                }
                let resp = req.call().with_context(|| {
                    format!("failed to download pack tarball {}", tarball_url)
                })?;
                let mut gz_bytes = Vec::new();
                resp.into_reader().read_to_end(&mut gz_bytes)?;
                let gz = GzDecoder::new(Cursor::new(gz_bytes));
                unpack_tar_files(gz, true)?
            }
        };

        let loaded = assemble_loaded_pack(&bref.commit_sha, &files)?;
        self.packs_by_sha
            .write()
            .unwrap()
            .insert(bref.commit_sha.clone(), loaded.clone());
        Ok(loaded)
    }
}

async fn handle_health(State(st): State<Arc<AppState>>) -> impl IntoResponse {
    let cached = st.packs_by_sha.read().unwrap().len();
    Json(serde_json::json!({
        "ok": true,
        "engine": "cq-server-rust",
        "cached_packs": cached
    }))
}

async fn handle_list_packs(State(st): State<Arc<AppState>>) -> Result<impl IntoResponse, (StatusCode, String)> {
    let st_clone = st.clone();
    let summaries = tokio::task::spawn_blocking(move || -> Vec<PackSummary> {
        let refs = st_clone.discover_branches(false);
        let mut list = Vec::new();
        for bref in refs.values() {
            if let Ok(pack) = st_clone.load_pack(bref) {
                list.push(pack.summary.clone());
            }
        }
        // Prefer Redis first if present for familiar default landing, else alphabetical
        list.sort_by(|a, b| {
            let a_redis = a.pack_slug.starts_with("redis");
            let b_redis = b.pack_slug.starts_with("redis");
            b_redis.cmp(&a_redis).then_with(|| a.pack_slug.cmp(&b.pack_slug))
        });
        list
    })
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let default_pack = summaries.first().map(|s| s.pack_slug.clone());
    Ok(Json(PacksListResponse {
        default_pack,
        packs: summaries,
    }))
}

async fn handle_bootstrap(
    State(st): State<Arc<AppState>>,
    AxumPath(slug): AxumPath<String>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, String)> {
    let st_clone = st.clone();
    let pack = tokio::task::spawn_blocking(move || -> Result<Arc<LoadedPack>> {
        let refs = st_clone.discover_branches(false);
        let bref = match refs.get(&slug) {
            Some(r) => r.clone(),
            None => {
                let refreshed = st_clone.discover_branches(true);
                refreshed
                    .get(&slug)
                    .cloned()
                    .with_context(|| format!("pack branch 'pack/{}' not found", slug))?
            }
        };
        st_clone.load_pack(&bref)
    })
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
    .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;

    Ok(pack.bootstrap.respond(&headers, "public, max-age=30"))
}

async fn handle_shard(
    State(st): State<Arc<AppState>>,
    AxumPath((slug, shard_id)): AxumPath<(String, String)>,
    Query(q): Query<ShardQuery>,
    headers: HeaderMap,
) -> Result<Response, (StatusCode, String)> {
    let clean_shard = shard_id.trim_end_matches(".json").to_string();
    let st_clone = st.clone();
    let rev_opt = q.rev.clone();
    let pack = tokio::task::spawn_blocking(move || -> Result<Arc<LoadedPack>> {
        if let Some(rev) = &rev_opt {
            if let Some(hit) = st_clone.packs_by_sha.read().unwrap().get(rev) {
                return Ok(hit.clone());
            }
        }
        let refs = st_clone.discover_branches(false);
        let bref = refs
            .get(&slug)
            .cloned()
            .with_context(|| format!("pack branch 'pack/{}' not found", slug))?;
        st_clone.load_pack(&bref)
    })
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
    .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;

    let blob = pack.shards.get(&clean_shard).ok_or_else(|| {
        (
            StatusCode::NOT_FOUND,
            format!("shard '{}' not found in pack", clean_shard),
        )
    })?;

    let cc = if q.rev.is_some() {
        "public, max-age=31536000, immutable"
    } else {
        "public, max-age=60"
    };
    Ok(blob.respond(&headers, cc))
}

async fn handle_refresh(State(st): State<Arc<AppState>>) -> impl IntoResponse {
    let st_clone = st.clone();
    let count = tokio::task::spawn_blocking(move || st_clone.discover_branches(true).len())
        .await
        .unwrap_or(0);
    Json(serde_json::json!({ "refreshed": true, "pack_branches": count }))
}

async fn handle_static(
    State(st): State<Arc<AppState>>,
    uri: axum::http::Uri,
    headers: HeaderMap,
) -> Response {
    let path = uri.path();
    if path.starts_with("/api/") {
        return (StatusCode::NOT_FOUND, "API endpoint not found").into_response();
    }
    let key = if path == "/" || path.is_empty() {
        "/index.html"
    } else {
        path
    };
    if let Some(asset) = st.static_assets.get(key) {
        return asset.respond(&headers, "public, max-age=60");
    }
    // SPA fallback to index.html
    if let Some(index) = st.static_assets.get("/index.html") {
        return index.respond(&headers, "no-cache");
    }
    (StatusCode::NOT_FOUND, "Not found").into_response()
}

fn build_embedded_assets() -> HashMap<&'static str, PrecompressedBlob> {
    let raw_files: &[(&'static str, &'static [u8], &'static str)] = &[
        (
            "/index.html",
            include_bytes!("../../../web/index.html"),
            "text/html; charset=utf-8",
        ),
        (
            "/styles.css",
            include_bytes!("../../../web/styles.css"),
            "text/css; charset=utf-8",
        ),
        (
            "/js/icons.js",
            include_bytes!("../../../web/js/icons.js"),
            "application/javascript; charset=utf-8",
        ),
        (
            "/js/instruments.js",
            include_bytes!("../../../web/js/instruments.js"),
            "application/javascript; charset=utf-8",
        ),
        (
            "/js/atlas.js",
            include_bytes!("../../../web/js/atlas.js"),
            "application/javascript; charset=utf-8",
        ),
        (
            "/js/app.js",
            include_bytes!("../../../web/js/app.js"),
            "application/javascript; charset=utf-8",
        ),
    ];

    let mut map = HashMap::with_capacity(raw_files.len());
    for &(route, bytes, ctype) in raw_files {
        map.insert(
            route,
            PrecompressedBlob::from_bytes(bytes.to_vec(), ctype, None),
        );
    }
    map
}

#[tokio::main]
async fn main() -> Result<()> {
    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let host = if env::var("K_SERVICE").is_ok() || env::var("CQ_BIND_ALL").is_ok() {
        [0, 0, 0, 0]
    } else {
        [127, 0, 0, 1]
    };

    let github_repo = env::var("CODEQUEST_GITHUB_REPO")
        .unwrap_or_else(|_| "ytianjao/CodeQuest".to_string());

    let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let git_repo_dir = env::var("CODEQUEST_GIT_REPO")
        .ok()
        .map(PathBuf::from)
        .or_else(|| {
            if cwd.join(".git").exists() {
                Some(cwd.clone())
            } else {
                None
            }
        });

    let packs_dir = env::var("CODEQUEST_PACKS_DIR")
        .ok()
        .map(PathBuf::from)
        .or_else(|| {
            let p = cwd.join("packs");
            if p.is_dir() {
                Some(p)
            } else {
                None
            }
        });

    let state = Arc::new(AppState {
        git_repo_dir,
        packs_dir,
        github_repo,
        refresh_ttl: Duration::from_secs(45),
        discovery: RwLock::new(DiscoveryCache {
            refs: BTreeMap::new(),
            github_etag: None,
            last_refresh: None,
        }),
        packs_by_sha: RwLock::new(HashMap::new()),
        static_assets: build_embedded_assets(),
    });

    // Warm up available packs asynchronously at boot
    let warm_state = state.clone();
    tokio::task::spawn_blocking(move || {
        let refs = warm_state.discover_branches(true);
        for bref in refs.values() {
            let _ = warm_state.load_pack(bref);
        }
    });

    let app = Router::new()
        .route("/healthz", get(handle_health))
        .route("/api/v1/health", get(handle_health))
        .route("/api/v1/packs", get(handle_list_packs))
        .route("/api/v1/packs/:slug/bootstrap", get(handle_bootstrap))
        .route("/api/v1/packs/:slug/shards/:shard_id", get(handle_shard))
        .route("/api/v1/packs/refresh", post(handle_refresh))
        .fallback(handle_static)
        .with_state(state);

    let addr = SocketAddr::from((host, port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    println!("CodeQuest Rust server listening at http://localhost:{}", port);
    axum::serve(listener, app).await?;
    Ok(())
}
