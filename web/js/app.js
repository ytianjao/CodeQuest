/* CodeQuest · Data-Driven Multi-Branch Minimalist Application Controller
 * Switches seamlessly between Git `pack/*` orphan data branches with isolated per-pack local progress.
 */

const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad2 = n => String(n).padStart(2, "0");

const PREF_KEY = "codequest-ui-prefs-v1";
let uiPrefs = { theme: "light", activeSlug: null };
try {
  const saved = JSON.parse(localStorage.getItem(PREF_KEY));
  if (saved && typeof saved === "object") uiPrefs = { ...uiPrefs, ...saved };
} catch {}

let availablePacks = [];
let activePack = null; // BootstrapPayload + runtime `symbols` map
let progress = null;
let uiView = {
  page: "learn", // "learn" | "map"
  drawerOpen: false,
  sourceStack: [],
  instState: {}
};

function savePrefs() {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(uiPrefs));
  } catch {}
}

function progressStorageKey(slug, commitSha) {
  return `codequest-pack:${slug}:${String(commitSha || "head").slice(0, 8)}`;
}

function createFreshProgress() {
  return {
    current: 1,
    steps: { 1: "predict" },
    done: [],
    verified: [],
    answers: {},
    aliases: {},
    exploredRumors: [],
    selectedAtlasNode: "n1",
    triplets: {},
    tripletChecked: false,
    tripletLocked: false
  };
}

function loadPackProgress(slug, commitSha) {
  try {
    const raw = JSON.parse(localStorage.getItem(progressStorageKey(slug, commitSha)));
    if (raw && typeof raw.current === "number") {
      return { ...createFreshProgress(), ...raw };
    }
  } catch {}
  return createFreshProgress();
}

function saveProgress() {
  if (!activePack || !progress) return;
  try {
    localStorage.setItem(
      progressStorageKey(activePack.manifest.pack_slug, activePack.commit_sha),
      JSON.stringify(progress)
    );
  } catch {}
}

function getInstState(part) {
  if (!uiView.instState[part]) {
    uiView.instState[part] = {};
  }
  return uiView.instState[part];
}

function applyTheme() {
  const isDark = uiPrefs.theme === "dark";
  document.documentElement.classList.toggle("theme-dark", isDark);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", isDark ? "#0a0c10" : "#fbfbfd");
}

let toastTimer = null;
function notify(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

function formatInlineCode(str) {
  const text = String(str ?? "");
  const codeSlots = [];
  const withPlaceholders = text.replace(/`([^`]+)`/g, (_, inner) => {
    const token = `\x00CODE_${codeSlots.length}\x00`;
    codeSlots.push(`<code>${esc(inner)}</code>`);
    return token;
  });
  let html = esc(withPlaceholders)
    .replace(/\*\*([\s\S]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
  return html.replace(/\x00CODE_(\d+)\x00/g, (_, idx) => codeSlots[Number(idx)] || "");
}

/* Render pre-tokenized `[start_char, end_char, kind]` spans computed offline by `cq-cli` */
const TOKEN_CLASSES = ["", "tok-kw", "tok-fn", "tok-ty", "tok-str", "tok-num", "tok-com"];
function renderPreTokenizedLine(text, spans) {
  if (!spans || !spans.length) return esc(text);
  const chars = Array.from(text);
  let out = "";
  let cursor = 0;
  for (const [start, end, kind] of spans) {
    if (start < cursor || end > chars.length || start >= end) continue;
    if (start > cursor) {
      out += esc(chars.slice(cursor, start).join(""));
    }
    const cls = TOKEN_CLASSES[kind] || "";
    const slice = esc(chars.slice(start, end).join(""));
    out += cls ? `<span class="${cls}">${slice}</span>` : slice;
    cursor = end;
  }
  if (cursor < chars.length) {
    out += esc(chars.slice(cursor).join(""));
  }
  return out;
}

async function ensureSymbolLoaded(symbolId) {
  if (!activePack || !symbolId) return null;
  if (activePack.symbols[symbolId]) return activePack.symbols[symbolId];
  const entry = activePack.index?.entries?.[symbolId];
  if (!entry) return null;

  const slug = activePack.manifest.pack_slug;
  const rev = activePack.commit_sha;
  const resp = await fetch(`/api/v1/packs/${encodeURIComponent(slug)}/shards/${encodeURIComponent(entry.shard)}?rev=${encodeURIComponent(rev)}`);
  if (!resp.ok) return null;
  const shardData = await resp.json();
  if (shardData && shardData.symbols) {
    Object.assign(activePack.symbols, shardData.symbols);
  }
  return activePack.symbols[symbolId] || null;
}

const packBootCache = {};

async function fetchPackBootstrap(slug) {
  if (packBootCache[slug]) return packBootCache[slug];
  const resp = await fetch(`/api/v1/packs/${encodeURIComponent(slug)}/bootstrap`);
  if (!resp.ok) return null;
  const boot = await resp.json();
  boot.symbols = { ...(boot.preload_symbols || {}) };
  packBootCache[slug] = boot;
  return boot;
}

async function switchPack(slug, updateUrl = true, showToast = false) {
  const boot = await fetchPackBootstrap(slug);
  if (!boot) {
    if (updateUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set("pack", slug);
      window.location.assign(`${url.pathname}${url.search}`);
      return true;
    }
    notify("加载项目分支数据失败");
    return false;
  }
  activePack = boot;
  uiPrefs.activeSlug = boot.manifest.pack_slug;
  savePrefs();

  progress = loadPackProgress(boot.manifest.pack_slug, boot.commit_sha);
  uiView.drawerOpen = false;
  uiView.sourceStack = [];
  uiView.instState = {};

  document.title = `CodeQuest · ${boot.manifest.title}`;
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set("pack", boot.manifest.pack_slug);
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }
  render();
  if (showToast) {
    notify(`已切换至 ${boot.manifest.title}`);
  }
  return true;
}

function renderCodeWindow(symId, showStackBtn = true) {
  const s = activePack?.symbols?.[symId];
  if (!s) return "";
  return `
    <div class="code-window">
      <div class="code-head">
        <span>${esc(s.file)} · L${s.start_line}–${s.end_line}</span>
        ${showStackBtn ? `
          <button id="open-stack-${symId}" class="code-stack-btn" data-act="open:${symId}">
            调用栈深挖 →
          </button>
        ` : `<span>${esc(s.symbol)}</span>`}
      </div>
      <div class="code-scroll" tabindex="0" aria-label="${esc(s.symbol)} 源码">
        <pre>${s.lines.map(ln => {
          const isHi = s.highlight_lines.includes(ln.no);
          return `<span class="c-line ${isHi ? "hi" : ""}"><i>${ln.no}</i><code>${renderPreTokenizedLine(ln.text, ln.spans)}</code></span>`;
        }).join("")}</pre>
      </div>
    </div>
  `;
}

/* ==================== TOP BAR (56PX SINGLE ROW) ==================== */
function renderTopbar() {
  const total = activePack ? activePack.quest.chapters.length : 0;
  const verCount = progress ? progress.verified.length : 0;
  const projTitle = activePack ? activePack.manifest.title : "加载中…";

  $("#header").innerHTML = `
    <div class="topbar-inner">
      <button id="brandBtn" class="brand-btn" data-act="openChapters" title="切换学习项目分支与章节">
        <span class="brand-mark">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">
            <path d="M19 5 14.5 14.5 5 19 9.5 9.5Z"/>
          </svg>
        </span>
        <span>CodeQuest</span>
        <span class="brand-sub">${esc(projTitle)} ▾</span>
      </button>

      <nav class="nav-pill" aria-label="主视图切换">
        <button id="nav-learn" class="${uiView.page === "learn" ? "active" : ""}" data-act="page:learn" ${uiView.page === "learn" ? 'aria-current="page"' : ""}>探索</button>
        <button id="nav-map" class="${uiView.page === "map" ? "active" : ""}" data-act="page:map" ${uiView.page === "map" ? 'aria-current="page"' : ""}>地图</button>
      </nav>

      <div class="top-actions">
        <button id="progressBtn" class="progress-pill" data-act="openChapters" title="切换项目分支或章节">
          <span class="progress-dot"></span>
          <span>${verCount}/${total}</span>
        </button>
        <button id="themeBtn" class="icon-circle" data-act="toggleTheme" aria-label="切换深浅色主题" title="切换外观主题">
          ${icon(uiPrefs.theme === "dark" ? "sun" : "moon", 17)}
        </button>
      </div>
    </div>
  `;
}

/* ==================== VIEW 1: SINGLE-FOCUS EXPLORATION ==================== */
function renderChapterRail() {
  const chapters = activePack.quest.chapters;
  const total = chapters.length;
  const finaleIdx = total + 1;
  const n = progress.current;
  const beat = progress.steps[n] || "predict";
  const curCh = chapters.find(c => c.part === n);
  const beats = [
    ["predict", "预测"],
    ["activity", "实验"],
    ["explain", "源码"],
    ["challenge", "验证"]
  ];

  const indices = [...chapters.map(c => c.part), finaleIdx];

  return `
    <div class="chapter-rail">
      <div class="rail-meta">
        <button id="chapterPickerBtn" class="chapter-picker" data-act="openChapters">
          <span class="chapter-num">${n === finaleIdx ? "终章" : `${pad2(n)}/${pad2(total)}`}</span>
          <span>${esc(n === finaleIdx ? "全链路推演" : (curCh?.title || ""))}</span>
          ${icon("down", 14)}
        </button>

        ${n < finaleIdx ? `
          <div class="beat-tabs" role="tablist" aria-label="学习步骤">
            ${beats.map(([id, label]) => `
              <button id="beat-${id}" class="beat-tab ${beat === id ? "active" : ""}" role="tab" aria-selected="${beat === id}" data-act="setStage:${id}">
                ${label}
              </button>
            `).join("")}
          </div>
        ` : `<span style="font-size:0.8rem;color:var(--text-tertiary)">因果整合</span>`}
      </div>

      <div class="rail-segments" style="--seg-count:${indices.length}" role="navigation" aria-label="章节进度条">
        ${indices.map(idx => {
          const isCur = n === idx;
          const isVer = idx < finaleIdx ? progress.verified.includes(idx) : progress.tripletLocked;
          const isDone = idx < finaleIdx ? progress.done.includes(idx) : progress.tripletLocked;
          const chObj = chapters.find(c => c.part === idx);
          const title = idx === finaleIdx ? "终章推演" : `${pad2(idx)} ${chObj?.title || ""}`;
          return `
            <button id="seg-${idx}" class="rail-seg ${isCur ? "current" : ""} ${isVer ? "verified" : isDone ? "done" : ""}" data-act="gotoLesson:${idx}" title="${esc(title)}" aria-label="${esc(title)}">
              <i></i>
            </button>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function renderChoices(items, pickedIdx, graded, correctIdx, actPrefix) {
  return `
    <div class="choice-stack" role="group">
      ${items.map((txt, i) => {
        const isPicked = pickedIdx === i;
        let cls = "choice-card";
        if (graded) {
          if (i === correctIdx) cls += " correct";
          else if (isPicked) cls += " wrong";
        } else if (isPicked) {
          cls += " selected";
        }
        return `
          <button id="${actPrefix}-opt-${i}" class="${cls}" data-act="${actPrefix}:${i}" aria-pressed="${isPicked}" ${graded ? "disabled" : ""}>
            <span class="choice-key">${"ABC"[i]}</span>
            <span class="choice-text">${formatInlineCode(txt)}</span>
          </button>
        `;
      }).join("")}
    </div>
  `;
}

function renderExploreStage() {
  const chapters = activePack.quest.chapters;
  const total = chapters.length;
  const finaleIdx = total + 1;
  const n = progress.current;
  if (n === finaleIdx) return renderFinaleStage();

  const ch = chapters.find(c => c.part === n) || chapters[0];
  const track = (activePack.manifest.tracks || []).find(t => t.id === ch.track_id);
  const beat = progress.steps[n] || "predict";
  const ans = progress.answers[n] || {};

  if (beat === "predict") {
    const p = ch.predict;
    const hasPicked = Number.isInteger(ans.predict);
    return `
      <div class="stage-focus">
        <span class="eyebrow-quiet">${esc(track ? track.title + " · " : "")}第一步 · 直觉预测</span>
        ${ch.user_story ? `<div class="user-story-lead">${formatInlineCode(ch.user_story)}</div>` : ""}
        <h1 class="focus-title">${formatInlineCode(p.question)}</h1>

        <div class="cmd-specimen">
          <div class="cmd-code">
            <span class="cmd-prompt">$</span>
            <span>${esc(p.command)}</span>
            ${p.missing_slot ? `<span class="cmd-missing">缺少 ${esc(p.missing_slot)}</span>` : ""}
          </div>
          <span class="cmd-context">${esc(p.context_tag)}</span>
        </div>

        ${renderChoices(p.choices, ans.predict, false, null, "pickPredict")}

        ${ans.hint ? `
          <div class="whisper-note tone-amber">
            <strong>思考线索</strong>
            ${formatInlineCode(p.hint)}
          </div>
        ` : ""}

        ${hasPicked ? `
          <div class="whisper-note">
            已记下你的直觉判断（选项 ${"ABC"[ans.predict]}），下一步用交互实验验证真实行为。
          </div>
        ` : ""}

        <div class="stage-actions">
          <button id="toggleHintBtn" class="btn-quiet" data-act="toggleHint">
            ${ans.hint ? "收起线索" : "看条线索"}
          </button>
          <button id="toActivityBtn" class="btn-primary ${hasPicked ? "btn-accent" : ""}" data-act="setStage:activity">
            动手实验 →
          </button>
        </div>
      </div>
    `;
  }

  if (beat === "activity") {
    return `
      <div class="stage-focus">
        <span class="eyebrow-quiet">第二步 · 机制实验</span>
        <h1 class="focus-title">${esc(ch.activity.title)}</h1>
        <p class="prose-lead">${formatInlineCode(ch.activity.lead)}</p>

        ${renderDeclarativeInstrument(n, ch.activity.instrument)}

        <div class="stage-actions">
          <button id="backToPredictBtn" class="btn-quiet" data-act="setStage:predict">← 返回预测</button>
          <button id="toExplainBtn" class="btn-primary btn-accent" data-act="setStage:explain">对照真实源码 →</button>
        </div>
      </div>
    `;
  }

  if (beat === "explain") {
    const guessed = Number.isInteger(ans.predict);
    const hit = guessed && ans.predict === ch.predict.correct_index;
    const srcObj = activePack.symbols[ch.explain_symbol];
    const rumor = ch.explain.rumor_id
      ? (activePack.quest.rumors || []).find(r => r.id === ch.explain.rumor_id)
      : null;
    const prs = [
      ...(ch.explain.pr_case ? [ch.explain.pr_case] : []),
      ...((ch.explain.pr_cases || []).filter(p => p.pr_number !== ch.explain.pr_case?.pr_number))
    ];
    const prNumsLabel = prs.map(p => `#${p.pr_number}`).join(" / ");
    const qas = ch.explain.interview_points || [];

    return `
      <div class="stage-focus">
        <span class="eyebrow-quiet">第三步 · 源码印证</span>
        <h1 class="focus-title">${formatInlineCode(ch.predict.question)}</h1>

        <div class="takeaway-card">
          <div class="takeaway-head">
            ${guessed ? (hit ? "✓ 你的初始直觉命中了真实源码设计" : "对照源码：看看工程实现实际是如何取舍的") : `${esc(activePack.manifest.title)} 核心机制`}
          </div>
          <p class="takeaway-body">${formatInlineCode(ch.explain.takeaway)}</p>
        </div>

        ${renderCodeWindow(ch.explain_symbol, true)}

        ${srcObj?.deep_note ? `
          <details class="deep-disclosure">
            <summary>
              <span>展开底层设计巧思 (${esc(srcObj.symbol)})</span>
              ${icon("down", 15)}
            </summary>
            <p>${formatInlineCode(srcObj.deep_note)}</p>
          </details>
        ` : ""}

        ${prs.length ? `
          <details class="deep-disclosure" id="pr-lesson-${n}">
            <summary>
              <span>历史 PR 踩坑反例 · 为什么不能那样设计？ (${esc(prNumsLabel)})</span>
              ${icon("down", 15)}
            </summary>
            <div>
              ${prs.map(pr => `
                <div class="pr-case-block">
                  <div class="pr-case-grid">
                    <div style="font-size:0.82rem;color:var(--text-tertiary);font-family:var(--mono)">
                      PR #${pr.pr_number} · <a href="${esc(pr.pr_url)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">${esc(pr.pr_title)} ↗</a>
                    </div>
                    <div class="pr-case-row danger-tone">
                      <strong>错误直觉 / 历史危险设计</strong>
                      ${formatInlineCode(pr.flawed_design)}
                    </div>
                    <div class="pr-case-row">
                      <strong>引发的真实线上故障</strong>
                      ${formatInlineCode(pr.incident)}
                    </div>
                    <div class="pr-case-row accent-tone">
                      <strong>源码防护契约</strong>
                      ${formatInlineCode(pr.fix_insight)}
                    </div>
                  </div>
                </div>
              `).join("")}
            </div>
          </details>
        ` : ""}

        ${qas.length ? `
          <details class="deep-disclosure" id="interview-qa-${n}">
            <summary>
              <span>高频面试追问与满分答法 (${qas.length} 题)</span>
              ${icon("down", 15)}
            </summary>
            <div>
              ${qas.map(qa => `
                <div class="qa-item">
                  <strong>Q：${formatInlineCode(qa.question)}</strong>
                  <p>${formatInlineCode(qa.answer)}</p>
                </div>
              `).join("")}
            </div>
          </details>
        ` : ""}

        ${rumor ? `
          <button id="rumor-btn-${rumor.id}" class="rumor-link" data-act="openRumorSheet:${rumor.id}">
            <span>${esc(rumor.question)}</span>
            <span style="color:var(--amber);font-weight:600">探秘 ›</span>
          </button>
        ` : ""}

        <div class="stage-actions">
          <button id="backToActivityBtn" class="btn-quiet" data-act="setStage:activity">← 实验</button>
          <button id="toChallengeBtn" class="btn-primary btn-accent" data-act="setStage:challenge">迁移小测 →</button>
        </div>
      </div>
    `;
  }

  // Beat 4: challenge
  const chal = ch.challenge;
  const isChecked = !!ans.checked;
  const isOk = ans.challenge === chal.answer_index;
  const nextCh = chapters.find(c => c.part === n + 1);

  return `
    <div class="stage-focus">
      <span class="eyebrow-quiet">第四步 · 迁移验证</span>
      <h1 class="focus-title">${formatInlineCode(chal.question)}</h1>

      ${renderChoices(chal.choices, ans.challenge, isChecked, chal.answer_index, "pickChallenge")}

      ${isChecked ? `
        <div class="whisper-note ${isOk ? "tone-accent" : ""}">
          <strong>${isOk ? "✓ 回答正确 · 已点亮本节掌握印记" : "再核对一下这一层的职责边界"}</strong>
          ${formatInlineCode(chal.reason)}
        </div>
      ` : ""}

      <div class="stage-actions">
        ${isChecked ? `
          <button id="retryChallengeBtn" class="btn-quiet" data-act="retryChallenge">重做本题</button>
          <button id="nextLessonBtn" class="btn-primary btn-accent" data-act="nextLesson">
            ${nextCh ? `下一节：${esc(nextCh.title)} →` : "进入终章推演 →"}
          </button>
        ` : `
          <button id="backToExplainBtn" class="btn-quiet" data-act="setStage:explain">← 回看源码</button>
          <button id="submitChallengeBtn" class="btn-primary btn-accent" data-act="submitChallenge" ${Number.isInteger(ans.challenge) ? "" : "disabled"}>
            确认答案
          </button>
        `}
      </div>
    </div>
  `;
}

function renderFinaleStage() {
  const fin = activePack.quest.finale;
  const allSelected = fin.cases.every(c => {
    const t = progress.triplets[c.id] || {};
    return t.func && t.outcome;
  });

  return `
    <div class="stage-focus">
      <span class="eyebrow-quiet">终章收官 · 全链路因果对齐</span>
      <h1 class="focus-title">${esc(fin.title)}</h1>
      <p class="prose-lead">${formatInlineCode(fin.lead)}</p>

      <div class="finale-list">
        ${fin.cases.map((c, idx) => {
          const cur = progress.triplets[c.id] || { func: "", outcome: "" };
          const solved = progress.tripletChecked && cur.func === c.correct_func && cur.outcome === c.correct_outcome;
          return `
            <div class="finale-card ${solved ? "solved" : ""}">
              <div class="finale-cmd">$ ${esc(c.command)}</div>
              <div class="finale-ctx">${esc(c.context)}</div>
              <div class="finale-selects">
                <select id="triplet-fn-${idx}" class="clean-select" data-triplet="${c.id}:func" aria-label="${esc(c.command)} 关键模块/函数" ${progress.tripletLocked ? "disabled" : ""}>
                  ${fin.func_options.map((opt, i) => `
                    <option value="${i === 0 ? "" : esc(opt)}" ${cur.func === opt ? "selected" : ""}>${esc(opt)}</option>
                  `).join("")}
                </select>
                <select id="triplet-out-${idx}" class="clean-select" data-triplet="${c.id}:outcome" aria-label="${esc(c.command)} 运行结果" ${progress.tripletLocked ? "disabled" : ""}>
                  ${fin.outcome_options.map((opt, i) => `
                    <option value="${i === 0 ? "" : esc(opt)}" ${cur.outcome === opt ? "selected" : ""}>${esc(opt)}</option>
                  `).join("")}
                </select>
              </div>
            </div>
          `;
        }).join("")}
      </div>

      ${progress.tripletChecked ? `
        <div class="whisper-note ${progress.tripletLocked ? "tone-accent" : "tone-amber"}">
          <strong>${progress.tripletLocked ? "✓ 全链路因果推演全部命中！" : "还有配对未对准"}</strong>
          ${progress.tripletLocked
            ? `你已完整贯通 ${esc(activePack.manifest.title)} 核心动线与高频面试知识体系。`
            : "再核对每一种边界异常实际触发的层级函数与状态副作用。"}
        </div>
      ` : ""}

      <div class="stage-actions">
        <button id="finaleMapBtn" class="btn-quiet" data-act="page:map">查看完整认知地图</button>
        ${progress.tripletLocked ? `
          <button id="restartCourseBtn" class="btn-primary" data-act="gotoLesson:1">回到第 01 节</button>
        ` : `
          <button id="verifyTripletBtn" class="btn-primary btn-accent" data-act="verifyTriplets" ${allSelected ? "" : "disabled"}>
            核验推演结果
          </button>
        `}
      </div>
    </div>
  `;
}

function renderLearningView() {
  if (!activePack) {
    return `<section class="focus-shell"><p style="color:var(--text-tertiary)">正在加载结构化项目分支…</p></section>`;
  }
  return `
    <section class="focus-shell">
      ${renderChapterRail()}
      ${renderExploreStage()}
    </section>
  `;
}

/* ==================== SLIDE-OVER CALL-STACK SOURCE DRAWER ==================== */
function renderDrawer() {
  const root = $("#drawer");
  const isOpen = uiView.drawerOpen && uiView.sourceStack.length > 0 && Boolean(activePack);
  root.classList.toggle("open", isOpen);
  root.setAttribute("aria-hidden", String(!isOpen));
  document.body.classList.toggle("drawer-open", isOpen);

  if (!isOpen) {
    root.innerHTML = "";
    return;
  }

  const activeId = uiView.sourceStack[uiView.sourceStack.length - 1];
  const s = activePack.symbols[activeId];
  if (!s) return;

  root.innerHTML = `
    <div class="drawer-backdrop" data-act="closeDrawer"></div>
    <div class="drawer-panel" role="dialog" aria-modal="true" aria-label="源码调用栈抽屉">
      <div class="drawer-top">
        <div class="stack-crumbs" aria-label="调用栈路径">
          ${uiView.sourceStack.map((id, idx) => `
            <button id="crumb-${idx}" class="crumb-btn ${idx === uiView.sourceStack.length - 1 ? "active" : ""}" data-act="popStack:${idx}">
              ${esc(activePack.symbols[id]?.symbol || activePack.index.entries[id]?.symbol || id)}
            </button>
          `).join('<span style="color:var(--text-tertiary);font-size:0.75rem">›</span>')}
        </div>
        <button id="closeDrawerBtn" class="icon-circle" data-act="closeDrawer" aria-label="关闭源码抽屉">
          ${icon("close", 18)}
        </button>
      </div>

      <div class="drawer-body">
        <p style="font-size:0.93rem;line-height:1.68;color:var(--text-secondary);margin-bottom:16px">
          ${formatInlineCode(s.summary)}
        </p>

        ${renderCodeWindow(activeId, false)}

        ${s.deep_note ? `
          <div class="whisper-note" style="margin-top:14px">
            <strong>实现细节批注</strong>
            ${formatInlineCode(s.deep_note)}
          </div>
        ` : ""}

        ${(s.calls && s.calls.length) ? `
          <div style="margin-top:20px">
            <div style="font-size:0.78rem;font-weight:600;color:var(--text-tertiary);margin-bottom:8px">顺着关联调用链追踪</div>
            <div class="callee-list">
              ${s.calls.map(c => `
                <button id="callee-${c.to}" class="callee-btn" data-act="pushStack:${c.to}">
                  <div>
                    <code style="font-size:0.84rem;font-weight:600;color:var(--text)">${esc(c.symbol)}</code>
                    <div style="font-size:0.78rem;color:var(--text-secondary);margin-top:2px">${esc(c.scent)}</div>
                  </div>
                  <span style="color:var(--accent)">→</span>
                </button>
              `).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    </div>
  `;
}

/* ==================== PROJECT BRANCH & CHAPTER SWITCHER SHEET ==================== */
function openSheet(html) {
  const dlg = $("#sheet");
  dlg.innerHTML = html;
  if (!dlg.open) dlg.showModal();
}

function closeSheet() {
  const dlg = $("#sheet");
  if (dlg && dlg.open) dlg.close();
}

function showChapterSheet() {
  if (!activePack) return;
  const chapters = activePack.quest.chapters;
  const total = chapters.length;
  const finaleIdx = total + 1;
  const curSlug = activePack.manifest.pack_slug;
  const tracks = activePack.manifest.tracks || [];

  const groupedHtml = tracks.length
    ? tracks.map(t => {
        const tChaps = chapters.filter(c => c.track_id === t.id);
        if (!tChaps.length) return "";
        return `
          <div class="track-group-label">${esc(t.title)}</div>
          ${tChaps.map(c => {
            const isVer = progress.verified.includes(c.part);
            const isCur = progress.current === c.part;
            return `
              <button id="sheet-chap-${c.part}" class="chapter-sheet-row ${isCur ? "active" : ""}" data-act="pickChapter:${c.part}">
                <span><code style="margin-right:8px;opacity:0.7">${pad2(c.part)}</code>${esc(c.title)}</span>
                <span style="font-size:0.82rem;color:${isVer ? "var(--accent)" : "var(--text-tertiary)"}">${isVer ? "✓ 已验证" : isCur ? "当前" : ""}</span>
              </button>
            `;
          }).join("")}
        `;
      }).join("")
    : chapters.map(c => `
        <button id="sheet-chap-${c.part}" class="chapter-sheet-row ${progress.current === c.part ? "active" : ""}" data-act="pickChapter:${c.part}">
          <span><code style="margin-right:8px;opacity:0.7">${pad2(c.part)}</code>${esc(c.title)}</span>
        </button>
      `).join("");

  openSheet(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
      <h2 id="sheetTitle" style="font-size:1.06rem;font-weight:660">切换学习项目与章节</h2>
      <button id="closeSheetBtn" class="icon-circle" data-act="closeSheet" aria-label="关闭">${icon("close", 18)}</button>
    </div>
    <p style="font-size:0.8rem;color:var(--text-tertiary);font-family:var(--mono)">
      分支 ${esc(activePack.manifest.branch)} · ${esc(activePack.manifest.upstream.repo)}@${esc(activePack.manifest.upstream.tag)}
    </p>

    ${availablePacks.length > 1 ? `
      <div class="pack-switcher" role="tablist" aria-label="切换代码库数据分支">
        ${availablePacks.map(p => `
          <button id="switch-pack-${p.pack_slug}" class="pack-pill ${p.pack_slug === curSlug ? "active" : ""}" role="tab" aria-selected="${p.pack_slug === curSlug}" data-act="switchPack:${p.pack_slug}">
            ${esc(p.title)} · ${p.chapter_count}章
          </button>
        `).join("")}
      </div>
    ` : ""}

    <div class="chapter-sheet-list">
      ${groupedHtml}
      <div class="track-group-label">全链路整合</div>
      <button id="sheet-chap-${finaleIdx}" class="chapter-sheet-row ${progress.current === finaleIdx ? "active" : ""}" data-act="pickChapter:${finaleIdx}">
        <span><code style="margin-right:8px;opacity:0.7">${pad2(finaleIdx)}</code>终章 · 全链路因果对齐</span>
        <span style="font-size:0.82rem;color:${progress.tripletLocked ? "var(--accent)" : "var(--text-tertiary)"}">${progress.tripletLocked ? "✓ 已完成" : ""}</span>
      </button>
    </div>

    <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
      <button id="resetProgressBtn" class="btn-quiet" style="font-size:0.82rem;color:var(--text-tertiary);padding:0 8px;height:32px" data-act="resetAll">重置本项目进度</button>
      <button class="btn-outline" style="height:34px" data-act="closeSheet">完成</button>
    </div>
  `);
}

function showRumorSheet(rumorId) {
  const b = (activePack?.quest?.rumors || []).find(r => r.id === rumorId);
  if (!b) return;
  if (!progress.exploredRumors.includes(rumorId)) {
    progress.exploredRumors.push(rumorId);
    saveProgress();
  }
  openSheet(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
      <span class="eyebrow-quiet" style="color:var(--amber);margin:0">支线探秘 · ${esc(b.code)}</span>
      <button class="icon-circle" data-act="closeSheet" aria-label="关闭">${icon("close", 18)}</button>
    </div>
    <h2 id="sheetTitle" style="font-size:1.12rem;font-weight:660;margin-bottom:10px">${esc(b.title)}</h2>
    <p style="font-size:0.92rem;line-height:1.68;color:var(--text-secondary);margin-bottom:18px">${formatInlineCode(b.summary)}</p>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="btn-quiet" data-act="closeSheet">关闭</button>
      <button class="btn-primary btn-accent" style="margin-left:0;height:38px;padding:0 16px;font-size:0.86rem" data-act="openFromSheet:${b.symbol_id}">查看源码 →</button>
    </div>
  `);
}

function showMobileNodeSheet(nodeId) {
  const node = (activePack?.atlas?.nodes || []).find(n => n.id === nodeId);
  if (!node) return;
  progress.selectedAtlasNode = nodeId;
  openSheet(`
    <div style="display:flex;justify-content:flex-end;margin-bottom:-8px">
      <button class="icon-circle" data-act="closeSheet" aria-label="关闭">${icon("close", 18)}</button>
    </div>
    <div id="sheetTitle">${renderNodeInspector(node)}</div>
  `);
}

/* ==================== RENDER & EVENT DISPATCH ==================== */
function render(preserveScroll = false) {
  applyTheme();
  renderTopbar();
  $("#content").innerHTML = uiView.page === "map" ? renderAtlasPage() : renderLearningView();
  renderDrawer();
  if (!preserveScroll) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

async function openSourceStack(symId) {
  const s = await ensureSymbolLoaded(symId);
  if (!s) return;
  uiView.sourceStack = [symId];
  uiView.drawerOpen = true;
  renderDrawer();
}

document.addEventListener("click", async e => {
  const sheetDlg = $("#sheet");
  if (sheetDlg && sheetDlg.open && e.target === sheetDlg) {
    closeSheet();
    return;
  }

  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const raw = btn.dataset.act;
  const sep = raw.indexOf(":");
  const act = sep === -1 ? raw : raw.slice(0, sep);
  const arg = sep === -1 ? "" : raw.slice(sep + 1);

  switch (act) {
    case "page":
      uiView.page = arg;
      render();
      break;

    case "toggleTheme":
      uiPrefs.theme = uiPrefs.theme === "dark" ? "light" : "dark";
      savePrefs();
      applyTheme();
      renderTopbar();
      break;

    case "openChapters":
      showChapterSheet();
      break;

    case "closeSheet":
      closeSheet();
      break;

    case "switchPack":
      closeSheet();
      if (activePack?.manifest?.pack_slug !== arg) {
        await switchPack(arg, true, true);
      }
      break;

    case "pickChapter":
    case "gotoLesson": {
      closeSheet();
      uiView.page = "learn";
      const target = Number(arg);
      const finaleIdx = activePack.quest.chapters.length + 1;
      progress.current = target;
      if (target < finaleIdx && !progress.steps[target]) {
        progress.steps[target] = "predict";
      }
      saveProgress();
      render();
      break;
    }

    case "setStage":
      progress.steps[progress.current] = arg;
      saveProgress();
      render();
      break;

    case "pickPredict": {
      const idx = Number(arg);
      progress.answers[progress.current] = { ...(progress.answers[progress.current] || {}), predict: idx };
      saveProgress();
      render(true);
      break;
    }

    case "toggleHint": {
      const cur = progress.answers[progress.current] || {};
      progress.answers[progress.current] = { ...cur, hint: !cur.hint };
      saveProgress();
      render(true);
      break;
    }

    case "instStep": {
      const [partStr, stepStr] = arg.split(":");
      getInstState(Number(partStr)).step = Number(stepStr);
      render(true);
      break;
    }

    case "instToggleA": {
      const st = getInstState(Number(arg));
      st.toggleA = !(st.toggleA !== undefined ? st.toggleA : true);
      render(true);
      break;
    }

    case "instToggleB": {
      const st = getInstState(Number(arg));
      st.toggleB = !st.toggleB;
      render(true);
      break;
    }

    case "pickChallenge": {
      const idx = Number(arg);
      progress.answers[progress.current] = { ...(progress.answers[progress.current] || {}), challenge: idx };
      saveProgress();
      render(true);
      break;
    }

    case "submitChallenge": {
      const n = progress.current;
      const ch = activePack.quest.chapters.find(c => c.part === n);
      const cur = progress.answers[n] || {};
      if (!ch || !Number.isInteger(cur.challenge)) return;
      const ok = cur.challenge === ch.challenge.answer_index;
      progress.answers[n] = { ...cur, checked: true };
      if (!progress.done.includes(n)) progress.done.push(n);
      if (ok && !cur.retried && !progress.verified.includes(n)) {
        progress.verified.push(n);
      }
      saveProgress();
      render(true);
      break;
    }

    case "retryChallenge": {
      const n = progress.current;
      const cur = progress.answers[n] || {};
      progress.answers[n] = { ...cur, challenge: undefined, checked: false, retried: true };
      saveProgress();
      render(true);
      break;
    }

    case "nextLesson": {
      const finaleIdx = activePack.quest.chapters.length + 1;
      const next = Math.min(finaleIdx, progress.current + 1);
      progress.current = next;
      if (next < finaleIdx && !progress.steps[next]) {
        progress.steps[next] = "predict";
      }
      saveProgress();
      render();
      break;
    }

    case "verifyTriplets": {
      progress.tripletChecked = true;
      const allOk = activePack.quest.finale.cases.every(c => {
        const t = progress.triplets[c.id] || {};
        return t.func === c.correct_func && t.outcome === c.correct_outcome;
      });
      progress.tripletLocked = allOk;
      saveProgress();
      render(true);
      break;
    }

    case "open":
      await openSourceStack(arg);
      break;

    case "openFromSheet":
      closeSheet();
      await openSourceStack(arg);
      break;

    case "openRumorSheet":
      showRumorSheet(arg);
      break;

    case "openRumorSrc": {
      const [branchId, symId] = arg.split(":");
      if (!progress.exploredRumors.includes(branchId)) {
        progress.exploredRumors.push(branchId);
        saveProgress();
      }
      closeSheet();
      await openSourceStack(symId);
      render(true);
      break;
    }

    case "pushStack": {
      const loaded = await ensureSymbolLoaded(arg);
      if (loaded) {
        const existingIdx = uiView.sourceStack.indexOf(arg);
        if (existingIdx !== -1) {
          uiView.sourceStack = uiView.sourceStack.slice(0, existingIdx + 1);
        } else {
          uiView.sourceStack.push(arg);
        }
        renderDrawer();
      }
      break;
    }

    case "popStack":
      uiView.sourceStack = uiView.sourceStack.slice(0, Number(arg) + 1);
      renderDrawer();
      break;

    case "closeDrawer":
      uiView.drawerOpen = false;
      renderDrawer();
      break;

    case "selectNode":
      progress.selectedAtlasNode = arg;
      saveProgress();
      render(true);
      break;

    case "openNodeSheet":
      showMobileNodeSheet(arg);
      break;

    case "saveAlias": {
      const input = $("#aliasInput");
      const val = (input?.value || "").trim();
      if (val) {
        progress.aliases[arg] = val;
        notify("已保存节点别名");
      } else {
        delete progress.aliases[arg];
        notify("已恢复默认名称");
      }
      saveProgress();
      closeSheet();
      render(true);
      break;
    }

    case "resetAll":
      closeSheet();
      progress = createFreshProgress();
      saveProgress();
      notify("已重置当前项目进度");
      render();
      break;
  }
});

document.addEventListener("input", e => {
  const sp = e.target.dataset?.scalePart;
  if (sp) {
    getInstState(Number(sp)).scale = Number(e.target.value);
    render(true);
  }
});

document.addEventListener("change", e => {
  const trip = e.target.dataset?.triplet;
  if (trip && progress) {
    const [caseId, field] = trip.split(":");
    progress.triplets[caseId] = { ...(progress.triplets[caseId] || {}), [field]: e.target.value };
    progress.tripletChecked = false;
    saveProgress();
    render(true);
  }
});

document.addEventListener("keydown", async e => {
  if (e.key === "Escape" && uiView.drawerOpen) {
    uiView.drawerOpen = false;
    renderDrawer();
    return;
  }
  if (e.target.matches("input, textarea, select") || !activePack || !progress) return;
  const finaleIdx = activePack.quest.chapters.length + 1;
  if ((e.key === "s" || e.key === "S") && uiView.page === "learn" && progress.current < finaleIdx) {
    e.preventDefault();
    if (uiView.drawerOpen) {
      uiView.drawerOpen = false;
      renderDrawer();
    } else {
      const ch = activePack.quest.chapters.find(c => c.part === progress.current);
      if (ch) await openSourceStack(ch.primary_symbol);
    }
  }
});

async function bootApp() {
  applyTheme();
  renderTopbar();
  try {
    const resp = await fetch("/api/v1/packs");
    const data = await resp.json();
    availablePacks = data.packs || [];
    const urlPack = new URL(window.location.href).searchParams.get("pack");
    const chosen = [urlPack, uiPrefs.activeSlug, data.default_pack]
      .find(s => s && availablePacks.some(p => p.pack_slug === s))
      || availablePacks[0]?.pack_slug;

    if (chosen) {
      await switchPack(chosen, Boolean(urlPack));
      // Pre-warm sibling branch packs during initial boot so modal switching is 0ms
      await Promise.allSettled(
        availablePacks
          .filter(p => p.pack_slug !== chosen)
          .map(p => fetchPackBootstrap(p.pack_slug))
      );
    } else {
      $("#content").innerHTML = `<section class="focus-shell"><p style="color:var(--text-secondary)">尚未发现任何 <code>pack/*</code> 数据分支。</p></section>`;
    }
  } catch {
    $("#content").innerHTML = `<section class="focus-shell"><p style="color:var(--danger)">连接后端服务失败，请确认 <code>cq-server</code> 已启动。</p></section>`;
  }
}

bootApp();
