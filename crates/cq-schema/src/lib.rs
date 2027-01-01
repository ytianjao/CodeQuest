use anyhow::{bail, ensure, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const PACK_FORMAT_VERSION: u32 = 1;
pub const SHARD_COUNT: usize = 16;

/// Compute deterministic shard ID (`s_0` .. `s_f`) from a symbol ID via BLAKE3.
pub fn shard_for_symbol(symbol_id: &str) -> String {
    let hash = blake3::hash(symbol_id.as_bytes());
    let hex = hash.to_hex();
    format!("s_{}", &hex.as_str()[0..1])
}

/// Top-level branch self-describing manifest (`pack.manifest.json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PackManifest {
    pub format_version: u32,
    pub pack_slug: String,
    pub branch: String,
    pub title: String,
    pub tagline: String,
    pub language: String,
    pub upstream: UpstreamMeta,
    pub tracks: Vec<UsageTrack>,
    pub stats: PackStats,
    pub shard_hashes: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpstreamMeta {
    pub repo: String,
    pub tag: String,
    pub commit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsageTrack {
    pub id: String,
    pub title: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PackStats {
    pub chapter_count: usize,
    pub rumor_count: usize,
    pub symbol_count: usize,
    pub pr_case_count: usize,
    pub shard_count: usize,
}

/// Summary entry returned by `GET /api/v1/packs`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PackSummary {
    pub pack_slug: String,
    pub branch: String,
    pub commit_sha: String,
    pub title: String,
    pub tagline: String,
    pub language: String,
    pub upstream_repo: String,
    pub upstream_tag: String,
    pub chapter_count: usize,
}

/// Guided curriculum (`curriculum/quest.json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestCurriculum {
    pub quest_title: String,
    pub chapters: Vec<ChapterSpec>,
    pub rumors: Vec<RumorBranch>,
    pub finale: FinaleChallenge,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterSpec {
    pub part: usize,
    pub track_id: String,
    pub title: String,
    pub user_story: String,
    pub primary_symbol: String,
    pub explain_symbol: String,
    pub predict: PredictBeat,
    pub activity: ActivityBeat,
    pub explain: ExplainBeat,
    pub challenge: ChallengeBeat,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PredictBeat {
    pub question: String,
    pub command: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub missing_slot: Option<String>,
    pub context_tag: String,
    pub choices: Vec<String>,
    pub correct_index: usize,
    pub hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivityBeat {
    pub title: String,
    pub lead: String,
    pub instrument: InstrumentSpec,
}

/// Five standardized declarative deterministic interactive instruments.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum InstrumentSpec {
    TimelineState {
        steps: Vec<TimelineStep>,
    },
    FrameSlicer {
        prefix_chip: String,
        frames: Vec<FrameSliceItem>,
    },
    GatePipeline {
        presets: Vec<GatePreset>,
    },
    StateMutation {
        modes: Vec<String>,
        toggle_a_on: String,
        toggle_a_off: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        toggle_b_label: Option<String>,
        cases: Vec<MutationCase>,
    },
    ComplexityWindow {
        variant: ComplexityVariant,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimelineStep {
    pub tab: String,
    pub headline: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrameSliceItem {
    pub token: String,
    pub headline: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GatePreset {
    pub label: String,
    pub command: String,
    pub context: String,
    pub gates: Vec<GateStatus>,
    pub reply_ok: bool,
    pub reply_wire: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GateStatus {
    pub step: String,
    /// `"pass"` | `"halt"` | `"idle"`
    pub status: String,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MutationCase {
    pub mode_index: usize,
    pub toggle_a: bool,
    pub toggle_b: bool,
    pub command: String,
    pub rows: Vec<KvRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KvRow {
    pub key: String,
    pub value: String,
    /// `"normal"` | `"ok"` | `"err"`
    pub tone: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "subkind", rename_all = "snake_case")]
pub enum ComplexityVariant {
    ScaleCompare {
        unit_label: String,
        min_n: u32,
        max_n: u32,
        step_n: u32,
        default_n: u32,
        schemes: Vec<ComplexityScheme>,
    },
    ByteWindow {
        cells: Vec<String>,
        phases: Vec<ByteWindowPhase>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComplexityScheme {
    pub name: String,
    pub big_o: String,
    /// `"half_n"` | `"log2_n"` | `"const_1"` | `"n"`
    pub formula: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ByteWindowPhase {
    pub tab: String,
    pub sent_count: usize,
    pub headline: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExplainBeat {
    pub takeaway: String,
    pub interview_points: Vec<InterviewPoint>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pr_case: Option<PrBugCase>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pr_cases: Vec<PrBugCase>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rumor_id: Option<String>,
}

impl ExplainBeat {
    pub fn all_pr_cases(&self) -> Vec<&PrBugCase> {
        let mut out: Vec<&PrBugCase> = self.pr_cases.iter().collect();
        if let Some(single) = &self.pr_case {
            if !out.iter().any(|p| p.pr_number == single.pr_number) {
                out.insert(0, single);
            }
        }
        out
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InterviewPoint {
    pub question: String,
    pub answer: String,
}

/// Real merged PR bug-fix counterexample explaining why alternative/naive designs fail.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrBugCase {
    pub pr_number: u32,
    pub pr_title: String,
    pub pr_url: String,
    pub flawed_design: String,
    pub incident: String,
    pub fix_insight: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChallengeBeat {
    pub question: String,
    pub choices: Vec<String>,
    pub answer_index: usize,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RumorBranch {
    pub id: String,
    pub code: String,
    pub title: String,
    pub question: String,
    pub parent_part: usize,
    pub symbol_id: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FinaleChallenge {
    pub title: String,
    pub lead: String,
    pub func_options: Vec<String>,
    pub outcome_options: Vec<String>,
    pub cases: Vec<TripletCase>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TripletCase {
    pub id: String,
    pub command: String,
    pub context: String,
    pub correct_func: String,
    pub correct_outcome: String,
}

/// Dual-mode non-overlapping cognitive map topology (`topology/atlas.json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AtlasTopology {
    pub canvas_height: u32,
    pub nodes: Vec<AtlasNode>,
    pub edges: Vec<AtlasEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AtlasNode {
    pub id: String,
    /// `"main"` | `"rumor"`
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub part: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rumor_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_part: Option<usize>,
    pub x: f64,
    pub y: f64,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mobile_title: Option<String>,
    pub short_sym: String,
    pub full_sym: String,
    pub symbol_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AtlasEdge {
    pub from: String,
    pub to: String,
    pub rumor: bool,
}

/// Lightweight routing index (`symbols/index.json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolIndex {
    pub entries: BTreeMap<String, SymbolIndexEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolIndexEntry {
    pub symbol: String,
    pub file: String,
    pub start_line: usize,
    pub end_line: usize,
    pub shard: String,
}

/// Sharded source code & pre-tokenized highlight slice (`symbols/shards/s_0..s_f.json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolShard {
    pub shard_id: String,
    pub symbols: BTreeMap<String, SymbolRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolRecord {
    pub id: String,
    pub symbol: String,
    pub file: String,
    pub start_line: usize,
    pub end_line: usize,
    pub highlight_lines: Vec<usize>,
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub deep_note: Option<String>,
    pub lines: Vec<SourceLine>,
    pub calls: Vec<CallLink>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourceLine {
    pub no: usize,
    pub text: String,
    /// `[start_char_idx, end_char_idx, token_kind]`
    /// `1=keyword, 2=function, 3=type, 4=string, 5=number, 6=comment`
    pub spans: Vec<[usize; 3]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CallLink {
    pub to: String,
    pub symbol: String,
    pub shard: String,
    pub scent: String,
}

/// Single-roundtrip bootstrap payload returned by `GET /api/v1/packs/{slug}/bootstrap`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootstrapPayload {
    pub commit_sha: String,
    pub manifest: PackManifest,
    pub quest: QuestCurriculum,
    pub atlas: AtlasTopology,
    pub index: SymbolIndex,
    pub preload_symbols: BTreeMap<String, SymbolRecord>,
}

/// Deterministic 5-gate validation across an assembled pack before publishing an orphan branch.
pub fn validate_pack(
    manifest: &PackManifest,
    quest: &QuestCurriculum,
    atlas: &AtlasTopology,
    index: &SymbolIndex,
    shards: &BTreeMap<String, SymbolShard>,
) -> Result<()> {
    ensure!(
        manifest.format_version == PACK_FORMAT_VERSION,
        "unsupported format_version {}",
        manifest.format_version
    );
    ensure!(!quest.chapters.is_empty(), "quest must contain chapters");
    ensure!(
        quest.chapters.len() == manifest.stats.chapter_count,
        "manifest chapter_count mismatch"
    );

    let track_ids: BTreeSet<&str> = manifest.tracks.iter().map(|t| t.id.as_str()).collect();
    let mut all_symbols: BTreeMap<&str, &SymbolRecord> = BTreeMap::new();
    for (sid, shard) in shards {
        for (sym_id, rec) in &shard.symbols {
            let expected_shard = shard_for_symbol(sym_id);
            ensure!(
                sid == &expected_shard,
                "symbol {} placed in {} instead of {}",
                sym_id,
                sid,
                expected_shard
            );
            ensure!(
                rec.start_line <= rec.end_line && !rec.lines.is_empty(),
                "invalid line range on symbol {}",
                sym_id
            );
            for &hl in &rec.highlight_lines {
                ensure!(
                    hl >= rec.start_line && hl <= rec.end_line,
                    "highlight line {} out of [{}, {}] on symbol {}",
                    hl,
                    rec.start_line,
                    rec.end_line,
                    sym_id
                );
            }
            for ln in &rec.lines {
                let char_len = ln.text.chars().count();
                for &[s, e, kind] in &ln.spans {
                    ensure!(
                        s <= e && e <= char_len && (1..=6).contains(&kind),
                        "invalid highlight span [{}, {}, {}] on {}:{}",
                        s,
                        e,
                        kind,
                        rec.file,
                        ln.no
                    );
                }
            }
            all_symbols.insert(sym_id.as_str(), rec);
        }
    }

    ensure!(
        all_symbols.len() == index.entries.len(),
        "index count ({}) != shard symbol count ({})",
        index.entries.len(),
        all_symbols.len()
    );

    // Gate 1 & 2: Curriculum + PR postmortems + symbol references
    let rumor_ids: BTreeSet<&str> = quest.rumors.iter().map(|r| r.id.as_str()).collect();
    for (idx, ch) in quest.chapters.iter().enumerate() {
        ensure!(ch.part == idx + 1, "chapter part sequence broken at {}", ch.part);
        ensure!(
            !ch.user_story.trim().is_empty(),
            "chapter {} must specify a non-empty user_story",
            ch.part
        );
        ensure!(
            track_ids.contains(ch.track_id.as_str()),
            "unknown track_id {} on chapter {}",
            ch.track_id,
            ch.part
        );
        ensure!(
            all_symbols.contains_key(ch.primary_symbol.as_str()),
            "missing primary_symbol {} on chapter {}",
            ch.primary_symbol,
            ch.part
        );
        ensure!(
            all_symbols.contains_key(ch.explain_symbol.as_str()),
            "missing explain_symbol {} on chapter {}",
            ch.explain_symbol,
            ch.part
        );
        ensure!(
            ch.predict.choices.len() == 3 && ch.predict.correct_index < 3,
            "invalid predict choices on chapter {}",
            ch.part
        );
        ensure!(
            ch.challenge.choices.len() == 3 && ch.challenge.answer_index < 3,
            "invalid challenge choices on chapter {}",
            ch.part
        );
        ensure!(
            ch.explain.interview_points.len() >= 2,
            "chapter {} must include at least 2 interview points",
            ch.part
        );
        let prs = ch.explain.all_pr_cases();
        ensure!(
            !prs.is_empty()
                && prs
                    .iter()
                    .all(|p| p.pr_number > 0 && !p.flawed_design.is_empty()),
            "chapter {} must include valid PR bug counterexamples",
            ch.part
        );
        if let Some(rid) = &ch.explain.rumor_id {
            ensure!(rumor_ids.contains(rid.as_str()), "missing rumor {}", rid);
        }
    }

    for r in &quest.rumors {
        ensure!(
            all_symbols.contains_key(r.symbol_id.as_str()),
            "missing rumor symbol {}",
            r.symbol_id
        );
    }

    // Verify all call-graph links resolve cleanly
    for (&sym_id, rec) in &all_symbols {
        for link in &rec.calls {
            let target_idx = index
                .entries
                .get(&link.to)
                .with_context(|| format!("dangling call link {} -> {}", sym_id, link.to))?;
            ensure!(
                target_idx.shard == link.shard,
                "mismatched target shard on {} -> {}",
                sym_id,
                link.to
            );
        }
    }

    // Gate 5: Desktop map AABB non-overlap geometry assertion (minimum desktop canvas 620x580, card 180x84)
    let canvas_w = 620.0_f64;
    let canvas_h = f64::from(atlas.canvas_height.max(500));
    let card_w = 180.0_f64;
    let card_h = 84.0_f64;
    let node_ids: BTreeSet<&str> = atlas.nodes.iter().map(|n| n.id.as_str()).collect();

    for e in &atlas.edges {
        ensure!(
            node_ids.contains(e.from.as_str()) && node_ids.contains(e.to.as_str()),
            "dangling atlas edge {} -> {}",
            e.from,
            e.to
        );
    }

    for i in 0..atlas.nodes.len() {
        let a = &atlas.nodes[i];
        ensure!(
            all_symbols.contains_key(a.symbol_id.as_str()),
            "atlas node {} references missing symbol {}",
            a.id,
            a.symbol_id
        );
        let ax = (a.x / 100.0) * canvas_w;
        let ay = (a.y / 100.0) * canvas_h;
        for b in atlas.nodes.iter().skip(i + 1) {
            let bx = (b.x / 100.0) * canvas_w;
            let by = (b.y / 100.0) * canvas_h;
            let overlap_x = (ax - bx).abs() < (card_w + 8.0);
            let overlap_y = (ay - by).abs() < (card_h + 8.0);
            if overlap_x && overlap_y {
                bail!(
                    "desktop atlas AABB collision between node '{}' ({:.1}%, {:.1}%) and '{}' ({:.1}%, {:.1}%)",
                    a.id,
                    a.x,
                    a.y,
                    b.id,
                    b.x,
                    b.y
                );
            }
        }
    }

    Ok(())
}
