mod tokenizer;

use anyhow::{bail, ensure, Context, Result};
use cq_schema::{
    shard_for_symbol, validate_pack, ActivityBeat, AtlasEdge, AtlasNode, AtlasTopology, CallLink,
    ChallengeBeat, ChapterSpec, ExplainBeat, FinaleChallenge, PackManifest, PackStats, PredictBeat,
    QuestCurriculum, RumorBranch, SourceLine, SymbolIndex, SymbolIndexEntry, SymbolRecord,
    SymbolShard, UpstreamMeta, UsageTrack, PACK_FORMAT_VERSION,
};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Authoring input spec consumed by `cq-cli build` to extract verbatim lines from a real target checkout.
#[derive(Debug, Deserialize)]
struct BuildSpec {
    pack_slug: String,
    branch: String,
    title: String,
    tagline: String,
    language: String,
    upstream: UpstreamMeta,
    tracks: Vec<UsageTrack>,
    quest_title: String,
    symbols: Vec<RawSymbolSpec>,
    chapters: Vec<RawChapterSpec>,
    rumors: Vec<RawRumorSpec>,
    finale: FinaleChallenge,
    atlas: RawAtlasSpec,
}

#[derive(Debug, Deserialize)]
struct RawSymbolSpec {
    key: String,
    symbol: String,
    file: String,
    start_line: usize,
    end_line: usize,
    highlight_lines: Vec<usize>,
    summary: String,
    deep_note: Option<String>,
    calls: Vec<RawCallSpec>,
}

#[derive(Debug, Deserialize)]
struct RawCallSpec {
    to_key: String,
    scent: String,
}

#[derive(Debug, Deserialize)]
struct RawChapterSpec {
    part: usize,
    track_id: String,
    title: String,
    user_story: String,
    primary_key: String,
    explain_key: String,
    predict: PredictBeat,
    activity: ActivityBeat,
    explain: ExplainBeat,
    challenge: ChallengeBeat,
}

#[derive(Debug, Deserialize)]
struct RawRumorSpec {
    id: String,
    code: String,
    title: String,
    question: String,
    parent_part: usize,
    symbol_key: String,
    summary: String,
}

#[derive(Debug, Deserialize)]
struct RawAtlasSpec {
    canvas_height: u32,
    nodes: Vec<RawAtlasNode>,
    edges: Vec<AtlasEdge>,
}

#[derive(Debug, Deserialize)]
struct RawAtlasNode {
    id: String,
    kind: String,
    part: Option<usize>,
    rumor_id: Option<String>,
    parent_part: Option<usize>,
    x: f64,
    y: f64,
    title: String,
    mobile_title: Option<String>,
    short_sym: String,
    full_sym: String,
    symbol_key: String,
}

fn deterministic_symbol_id(file: &str, symbol: &str, start_line: usize) -> String {
    let seed = format!("{}::{}::{}", file, symbol, start_line);
    let h = blake3::hash(seed.as_bytes()).to_hex();
    format!("sym_{}", &h.as_str()[0..10])
}

fn write_canonical_json<T: serde::Serialize>(path: &Path, val: &T) -> Result<String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut text = serde_json::to_string_pretty(val)?;
    text.push('\n');
    let digest = blake3::hash(text.as_bytes()).to_hex().to_string();
    fs::write(path, text.as_bytes())?;
    Ok(digest)
}

fn cmd_build(target_repo: &Path, spec_path: &Path, out_dir: &Path) -> Result<()> {
    let raw_json = fs::read_to_string(spec_path)
        .with_context(|| format!("failed to read spec {}", spec_path.display()))?;
    let spec: BuildSpec = serde_json::from_str(&raw_json)
        .with_context(|| format!("invalid JSON in spec {}", spec_path.display()))?;

    // First pass: map human symbol keys -> content-addressed `sym_<10hex>` IDs
    let mut key_to_id: BTreeMap<String, String> = BTreeMap::new();
    let mut key_to_name: BTreeMap<String, String> = BTreeMap::new();
    for s in &spec.symbols {
        let sym_id = deterministic_symbol_id(&s.file, &s.symbol, s.start_line);
        if key_to_id.insert(s.key.clone(), sym_id).is_some() {
            bail!("duplicate symbol key '{}'", s.key);
        }
        key_to_name.insert(s.key.clone(), s.symbol.clone());
    }

    let resolve_key = |k: &str| -> Result<String> {
        key_to_id
            .get(k)
            .cloned()
            .with_context(|| format!("unknown symbol key '{}'", k))
    };

    // Second pass: slice verbatim lines directly from the real checked-out target repository
    let mut index_entries: BTreeMap<String, SymbolIndexEntry> = BTreeMap::new();
    let mut shards: BTreeMap<String, SymbolShard> = BTreeMap::new();
    for hex_idx in 0..16 {
        let sid = format!("s_{:x}", hex_idx);
        shards.insert(
            sid.clone(),
            SymbolShard {
                shard_id: sid,
                symbols: BTreeMap::new(),
            },
        );
    }

    for s in &spec.symbols {
        let sym_id = resolve_key(&s.key)?;
        let shard_id = shard_for_symbol(&sym_id);
        let src_path = target_repo.join(&s.file);
        let file_content = fs::read_to_string(&src_path).with_context(|| {
            format!(
                "missing target source file '{}' for symbol '{}'",
                src_path.display(),
                s.key
            )
        })?;
        let all_lines: Vec<&str> = file_content.lines().collect();
        ensure!(
            s.start_line >= 1 && s.end_line >= s.start_line && s.end_line <= all_lines.len(),
            "line range {}..={} out of file bounds (1..={}) in {}",
            s.start_line,
            s.end_line,
            all_lines.len(),
            s.file
        );

        let raw_slice = &all_lines[(s.start_line - 1)..s.end_line];
        let expanded: Vec<String> = raw_slice.iter().map(|l| l.replace('\t', "    ")).collect();
        let min_indent = expanded
            .iter()
            .filter(|l| !l.trim().is_empty())
            .map(|l| l.chars().take_while(|c| *c == ' ').count())
            .min()
            .unwrap_or(0);

        let mut source_lines = Vec::with_capacity(expanded.len());
        for (offset, ln) in expanded.iter().enumerate() {
            let line_no = s.start_line + offset;
            let trimmed_indent: String = if ln.len() >= min_indent {
                ln.chars().skip(min_indent).collect()
            } else {
                String::new()
            };
            let spans = tokenizer::tokenize_line(&trimmed_indent, &spec.language);
            source_lines.push(SourceLine {
                no: line_no,
                text: trimmed_indent,
                spans,
            });
        }

        let mut call_links = Vec::new();
        for c in &s.calls {
            let target_id = resolve_key(&c.to_key)?;
            let target_sym = key_to_name.get(&c.to_key).cloned().unwrap_or_default();
            let target_shard = shard_for_symbol(&target_id);
            call_links.push(CallLink {
                to: target_id,
                symbol: target_sym,
                shard: target_shard,
                scent: c.scent.clone(),
            });
        }

        index_entries.insert(
            sym_id.clone(),
            SymbolIndexEntry {
                symbol: s.symbol.clone(),
                file: s.file.clone(),
                start_line: s.start_line,
                end_line: s.end_line,
                shard: shard_id.clone(),
            },
        );

        let rec = SymbolRecord {
            id: sym_id.clone(),
            symbol: s.symbol.clone(),
            file: s.file.clone(),
            start_line: s.start_line,
            end_line: s.end_line,
            highlight_lines: s.highlight_lines.clone(),
            summary: s.summary.clone(),
            deep_note: s.deep_note.clone(),
            lines: source_lines,
            calls: call_links,
        };

        shards
            .get_mut(&shard_id)
            .expect("shard initialized")
            .symbols
            .insert(sym_id, rec);
    }

    // Remove empty shards? Keeping non-empty or all 16 deterministic shards: keep all non-empty shards cleanly
    shards.retain(|_, sh| !sh.symbols.is_empty());

    let mut chapters = Vec::with_capacity(spec.chapters.len());
    for ch in spec.chapters {
        chapters.push(ChapterSpec {
            part: ch.part,
            track_id: ch.track_id,
            title: ch.title,
            user_story: ch.user_story,
            primary_symbol: resolve_key(&ch.primary_key)?,
            explain_symbol: resolve_key(&ch.explain_key)?,
            predict: ch.predict,
            activity: ch.activity,
            explain: ch.explain,
            challenge: ch.challenge,
        });
    }

    let mut rumors = Vec::with_capacity(spec.rumors.len());
    for r in spec.rumors {
        rumors.push(RumorBranch {
            id: r.id,
            code: r.code,
            title: r.title,
            question: r.question,
            parent_part: r.parent_part,
            symbol_id: resolve_key(&r.symbol_key)?,
            summary: r.summary,
        });
    }

    let quest = QuestCurriculum {
        quest_title: spec.quest_title,
        chapters,
        rumors,
        finale: spec.finale,
    };

    let mut atlas_nodes = Vec::with_capacity(spec.atlas.nodes.len());
    for n in spec.atlas.nodes {
        atlas_nodes.push(AtlasNode {
            id: n.id,
            kind: n.kind,
            part: n.part,
            rumor_id: n.rumor_id,
            parent_part: n.parent_part,
            x: n.x,
            y: n.y,
            title: n.title,
            mobile_title: n.mobile_title,
            short_sym: n.short_sym,
            full_sym: n.full_sym,
            symbol_id: resolve_key(&n.symbol_key)?,
        });
    }

    let atlas = AtlasTopology {
        canvas_height: spec.atlas.canvas_height,
        nodes: atlas_nodes,
        edges: spec.atlas.edges,
    };

    let index = SymbolIndex {
        entries: index_entries,
    };

    if out_dir.exists() {
        fs::remove_dir_all(out_dir)?;
    }
    fs::create_dir_all(out_dir)?;

    let mut shard_hashes = BTreeMap::new();
    for (sid, sh) in &shards {
        let rel = format!("symbols/shards/{}.json", sid);
        let digest = write_canonical_json(&out_dir.join(&rel), sh)?;
        shard_hashes.insert(sid.clone(), digest);
    }

    write_canonical_json(&out_dir.join("curriculum/quest.json"), &quest)?;
    write_canonical_json(&out_dir.join("topology/atlas.json"), &atlas)?;
    write_canonical_json(&out_dir.join("symbols/index.json"), &index)?;

    let pr_total: usize = quest
        .chapters
        .iter()
        .map(|c| c.explain.all_pr_cases().len())
        .sum();
    let qa_total: usize = quest
        .chapters
        .iter()
        .map(|c| c.explain.interview_points.len())
        .sum();

    let manifest = PackManifest {
        format_version: PACK_FORMAT_VERSION,
        pack_slug: spec.pack_slug,
        branch: spec.branch,
        title: spec.title,
        tagline: spec.tagline,
        language: spec.language,
        upstream: spec.upstream,
        tracks: spec.tracks,
        stats: PackStats {
            chapter_count: quest.chapters.len(),
            rumor_count: quest.rumors.len(),
            symbol_count: index.entries.len(),
            pr_case_count: pr_total,
            shard_count: shards.len(),
        },
        shard_hashes,
    };

    validate_pack(&manifest, &quest, &atlas, &index, &shards)?;
    write_canonical_json(&out_dir.join("pack.manifest.json"), &manifest)?;

    println!(
        "[OK] Built & validated pack '{}' ({} chapters, {} symbols, {} PR cases, {} interview Q&As across {} shards) -> {}",
        manifest.pack_slug,
        manifest.stats.chapter_count,
        manifest.stats.symbol_count,
        pr_total,
        qa_total,
        manifest.stats.shard_count,
        out_dir.display()
    );
    Ok(())
}

fn load_and_validate_dir(dir: &Path) -> Result<PackManifest> {
    let manifest: PackManifest =
        serde_json::from_str(&fs::read_to_string(dir.join("pack.manifest.json"))?)?;
    let quest: QuestCurriculum =
        serde_json::from_str(&fs::read_to_string(dir.join("curriculum/quest.json"))?)?;
    let atlas: AtlasTopology =
        serde_json::from_str(&fs::read_to_string(dir.join("topology/atlas.json"))?)?;
    let index: SymbolIndex =
        serde_json::from_str(&fs::read_to_string(dir.join("symbols/index.json"))?)?;

    let mut shards = BTreeMap::new();
    for (sid, expected_hash) in &manifest.shard_hashes {
        let p = dir.join(format!("symbols/shards/{}.json", sid));
        let raw = fs::read_to_string(&p)
            .with_context(|| format!("missing shard file {}", p.display()))?;
        let actual_hash = blake3::hash(raw.as_bytes()).to_hex().to_string();
        ensure!(
            &actual_hash == expected_hash,
            "shard {} hash mismatch ({} != {})",
            sid,
            actual_hash,
            expected_hash
        );
        let sh: SymbolShard = serde_json::from_str(&raw)?;
        shards.insert(sid.clone(), sh);
    }

    validate_pack(&manifest, &quest, &atlas, &index, &shards)?;
    Ok(manifest)
}

/// Recursively write a directory into `.git/objects` using Git plumbing (`hash-object` + `mktree`),
/// returning the resulting tree SHA without touching the working tree or index.
fn git_write_tree_recursive(git_repo: &Path, dir: &Path) -> Result<String> {
    let mut entries: Vec<(String, PathBuf, bool)> = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let is_dir = entry.file_type()?.is_dir();
        entries.push((name, path, is_dir));
    }
    entries.sort_by(|a, b| a.0.cmp(&b.0));

    let mut mktree_input = String::new();
    for (name, path, is_dir) in entries {
        if is_dir {
            let subtree_sha = git_write_tree_recursive(git_repo, &path)?;
            mktree_input.push_str(&format!("040000 tree {}\t{}\n", subtree_sha, name));
        } else {
            let out = Command::new("git")
                .arg("-C")
                .arg(git_repo)
                .args(["hash-object", "-w", "--"])
                .arg(&path)
                .output()
                .context("failed to run git hash-object")?;
            ensure!(
                out.status.success(),
                "git hash-object failed: {}",
                String::from_utf8_lossy(&out.stderr)
            );
            let blob_sha = String::from_utf8(out.stdout)?.trim().to_string();
            mktree_input.push_str(&format!("100644 blob {}\t{}\n", blob_sha, name));
        }
    }

    let mut child = Command::new("git")
        .arg("-C")
        .arg(git_repo)
        .arg("mktree")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .context("failed to spawn git mktree")?;
    child
        .stdin
        .as_mut()
        .context("missing mktree stdin")?
        .write_all(mktree_input.as_bytes())?;
    let out = child.wait_with_output()?;
    ensure!(
        out.status.success(),
        "git mktree failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    Ok(String::from_utf8(out.stdout)?.trim().to_string())
}

fn cmd_publish_branch(dir: &Path, git_repo: &Path, branch: &str) -> Result<()> {
    let manifest = load_and_validate_dir(dir)?;
    ensure!(
        branch.starts_with("pack/"),
        "data branch must use 'pack/<slug>' prefix (got '{}')",
        branch
    );
    let tree_sha = git_write_tree_recursive(git_repo, dir)?;
    let msg = format!(
        "pack({}): structured analysis for {} @ {} ({})",
        manifest.pack_slug, manifest.upstream.repo, manifest.upstream.tag, manifest.upstream.commit
    );

    // Create rootless orphan commit (`git commit-tree <tree> -m <msg>` with zero `-p` flags!)
    let commit_out = Command::new("git")
        .arg("-C")
        .arg(git_repo)
        .args(["commit-tree", &tree_sha, "-m", &msg])
        .output()
        .context("failed to run git commit-tree")?;
    ensure!(
        commit_out.status.success(),
        "git commit-tree failed: {}",
        String::from_utf8_lossy(&commit_out.stderr)
    );
    let commit_sha = String::from_utf8(commit_out.stdout)?.trim().to_string();

    let ref_name = format!("refs/heads/{}", branch);
    let update_out = Command::new("git")
        .arg("-C")
        .arg(git_repo)
        .args(["update-ref", &ref_name, &commit_sha])
        .output()
        .context("failed to run git update-ref")?;
    ensure!(
        update_out.status.success(),
        "git update-ref failed: {}",
        String::from_utf8_lossy(&update_out.stderr)
    );

    println!(
        "[OK] Published rootless orphan branch '{}' -> commit {} (tree {})",
        branch, commit_sha, tree_sha
    );
    Ok(())
}

fn parse_flag(args: &[String], flag: &str) -> Result<String> {
    for w in args.windows(2) {
        if w[0] == flag {
            return Ok(w[1].clone());
        }
    }
    bail!("missing required flag '{}'", flag)
}

fn main() -> Result<()> {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        bail!(
            "Usage:\n  cq-cli build --repo <target_repo> --spec <spec.json> --out <pack_dir>\n  cq-cli validate --dir <pack_dir>\n  cq-cli publish-branch --dir <pack_dir> --git-repo <codequest_repo> --branch <pack/slug>"
        );
    }

    match args[1].as_str() {
        "build" => {
            let repo = PathBuf::from(parse_flag(&args, "--repo")?);
            let spec = PathBuf::from(parse_flag(&args, "--spec")?);
            let out = PathBuf::from(parse_flag(&args, "--out")?);
            cmd_build(&repo, &spec, &out)
        }
        "validate" => {
            let dir = PathBuf::from(parse_flag(&args, "--dir")?);
            let m = load_and_validate_dir(&dir)?;
            println!(
                "[OK] Pack '{}' passed all 5 validation gates ({} chapters, {} symbols).",
                m.pack_slug, m.stats.chapter_count, m.stats.symbol_count
            );
            Ok(())
        }
        "publish-branch" => {
            let dir = PathBuf::from(parse_flag(&args, "--dir")?);
            let repo = PathBuf::from(parse_flag(&args, "--git-repo")?);
            let branch = parse_flag(&args, "--branch")?;
            cmd_publish_branch(&dir, &repo, &branch)
        }
        other => bail!("unknown subcommand '{}'", other),
    }
}
