/* CodeQuest · Minimalist Single-Focus Application Controller
 * Dual-Core Navigation: [探索 | 地图] + On-Demand Slide-Over Call-Stack Source Drawer
 */

const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad2 = n => String(n).padStart(2, "0");
const STORAGE_KEY = "codequest-minimal-redis-v3";
const PART_IDS = [1, 2, 3, 4, 5, 6, 7];

function createInitialState() {
  return {
    page: "learn", // "learn" | "map"
    theme: "light", // "light" | "dark"
    current: 1, // 1..7 or 8 (finale)
    steps: { 1: "predict" }, // "predict" | "activity" | "explain" | "challenge"
    done: [],
    verified: [],
    answers: {},
    aliases: {},
    exploredRumors: [],
    selectedAtlasNode: "n1",
    arityCmd: "SET name",
    designScale: 240,
    designChoice: 2,
    lessonExp: { 1: 0, 2: 2, 3: 0, 6: 1, 7: 0 },
    nxKeyExists: true,
    nxKeepTtl: false,
    triplets: {
      case_arity: { func: "", outcome: "" },
      case_syntax: { func: "", outcome: "" },
      case_nx: { func: "", outcome: "" }
    },
    tripletChecked: false,
    tripletLocked: false,
    drawerOpen: false,
    sourceStack: []
  };
}

let state;
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (saved && typeof saved.current === "number") {
    state = { ...createInitialState(), ...saved, drawerOpen: false };
  }
} catch {}
if (!state) {
  state = createInitialState();
}

function saveState() {
  try {
    const toSave = { ...state, drawerOpen: false };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch {}
}

function applyTheme() {
  document.documentElement.classList.toggle("theme-dark", state.theme === "dark");
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", state.theme === "dark" ? "#0a0c10" : "#fbfbfd");
  }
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

/* Inline code backtick & key identifier formatter */
function formatInlineCode(str) {
  const text = String(str ?? "");
  if (text.includes("`")) {
    return text.split(/(`[^`]+`)/g).map(seg => {
      if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
        return `<code>${esc(seg.slice(1, -1))}</code>`;
      }
      return esc(seg);
    }).join("");
  }
  return esc(text).replace(
    /\b(createClient|readQueryFromClient|processMultibulkBuffer|processInputBuffer|aeProcessEvents|aeApiPoll|lookupCommand|lookupCommandLogic|processCommand|commandCheckArity|setCommand|setGenericCommand|parseExtendedStringArgumentsOrReply|setKey|addReply|connWrite|c-&gt;querybuf|c-&gt;argv|c-&gt;argc|c-&gt;buf|c-&gt;sentlen|arity|querybuf|NX|XX|EX|KEEPTTL)\b/g,
    "<code>$1</code>"
  );
}

/* Lightweight C syntax highlighter */
const C_KEYWORDS = new Set(["if", "else", "for", "while", "return", "break", "struct", "int", "void", "char", "const", "NULL", "sizeof"]);
function highlightC(line) {
  let out = "";
  let i = 0;
  while (i < line.length) {
    if (line[i] === "/" && line[i + 1] === "/") {
      out += `<span class="tok-com">${esc(line.slice(i))}</span>`;
      break;
    }
    if (line[i] === '"') {
      let j = i + 1;
      while (j < line.length && (line[j] !== '"' || line[j - 1] === "\\")) j++;
      out += `<span class="tok-str">${esc(line.slice(i, j + 1))}</span>`;
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(line[i])) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (C_KEYWORDS.has(word)) {
        out += `<span class="tok-kw">${word}</span>`;
      } else if (line[j] === "(") {
        out += `<span class="tok-fn">${word}</span>`;
      } else {
        out += word;
      }
      i = j;
      continue;
    }
    if (/\d/.test(line[i])) {
      let j = i + 1;
      while (j < line.length && /[0-9xXa-fA-F]/.test(line[j])) j++;
      out += `<span class="tok-num">${line.slice(i, j)}</span>`;
      i = j;
      continue;
    }
    out += esc(line[i]);
    i++;
  }
  return out;
}

function renderCodeWindow(srcId, showStackBtn = true) {
  const s = SOURCES[srcId];
  if (!s) return "";
  return `
    <div class="code-window">
      <div class="code-head">
        <span>${esc(s.file)} · L${s.start}–${s.end}</span>
        ${showStackBtn ? `
          <button id="open-stack-${srcId}" class="code-stack-btn" data-act="open:${srcId}">
            调用栈深挖 →
          </button>
        ` : `<span>${esc(s.symbol)}</span>`}
      </div>
      <div class="code-scroll" tabindex="0" aria-label="${esc(s.symbol)} 源码">
        <pre>${s.lines.map((ln, idx) => {
          const lineNo = s.start + idx;
          const isHi = s.hi.includes(lineNo);
          return `<span class="c-line ${isHi ? "hi" : ""}"><i>${lineNo}</i><code>${highlightC(ln)}</code></span>`;
        }).join("")}</pre>
      </div>
    </div>
  `;
}

/* ==================== TOP BAR (56PX SINGLE ROW) ==================== */
function renderTopbar() {
  $("#header").innerHTML = `
    <div class="topbar-inner">
      <button id="brandBtn" class="brand-btn" data-act="openChapters" title="切换探索章节">
        <span class="brand-mark">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">
            <path d="M19 5 14.5 14.5 5 19 9.5 9.5Z"/>
          </svg>
        </span>
        <span>CodeQuest</span>
        <span class="brand-sub">Redis 7.2</span>
      </button>

      <nav class="nav-pill" aria-label="主视图切换">
        <button id="nav-learn" class="${state.page === "learn" ? "active" : ""}" data-act="page:learn" ${state.page === "learn" ? 'aria-current="page"' : ""}>探索</button>
        <button id="nav-map" class="${state.page === "map" ? "active" : ""}" data-act="page:map" ${state.page === "map" ? 'aria-current="page"' : ""}>地图</button>
      </nav>

      <div class="top-actions">
        <button id="progressBtn" class="progress-pill" data-act="openChapters" title="探索进度与章节跳转">
          <span class="progress-dot"></span>
          <span>${state.verified.length}/7</span>
        </button>
        <button id="themeBtn" class="icon-circle" data-act="toggleTheme" aria-label="切换深浅色主题" title="切换外观主题">
          ${icon(state.theme === "dark" ? "sun" : "moon", 17)}
        </button>
      </div>
    </div>
  `;
}

/* ==================== VIEW 1: SINGLE-FOCUS EXPLORATION ==================== */
function renderChapterRail() {
  const n = state.current;
  const beat = state.steps[n] || "predict";
  const beats = [
    ["predict", "预测"],
    ["activity", "实验"],
    ["explain", "源码"],
    ["challenge", "验证"]
  ];
  const chapterLabel = n === 8
    ? "终章 · 全链路推演"
    : `${pad2(n)} · ${QUEST_COURSE[n].title}`;

  return `
    <div class="chapter-rail">
      <div class="rail-meta">
        <button id="chapterPickerBtn" class="chapter-picker" data-act="openChapters">
          <span class="chapter-num">${n === 8 ? "08" : pad2(n)}/07</span>
          <span>${esc(n === 8 ? "终章推演" : QUEST_COURSE[n].title)}</span>
          ${icon("down", 14)}
        </button>

        ${n < 8 ? `
          <div class="beat-tabs" role="tablist" aria-label="学习步骤">
            ${beats.map(([id, label]) => `
              <button id="beat-${id}" class="beat-tab ${beat === id ? "active" : ""}" role="tab" aria-selected="${beat === id}" data-act="setStage:${id}">
                ${label}
              </button>
            `).join("")}
          </div>
        ` : `<span style="font-size:0.8rem;color:var(--text-tertiary)">因果整合</span>`}
      </div>

      <div class="rail-segments" role="navigation" aria-label="章节进度条">
        ${[1, 2, 3, 4, 5, 6, 7, 8].map(idx => {
          const isCur = n === idx;
          const isVer = idx < 8 ? state.verified.includes(idx) : state.tripletLocked;
          const isDone = idx < 8 ? state.done.includes(idx) : state.tripletLocked;
          const title = idx === 8 ? "终章推演" : `${pad2(idx)} ${QUEST_COURSE[idx].title}`;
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
  const n = state.current;
  if (n === 8) return renderFinaleStage();

  const lesson = QUEST_COURSE[n];
  const beat = state.steps[n] || "predict";
  const ans = state.answers[n] || {};

  if (beat === "predict") {
    const hasPicked = Number.isInteger(ans.predict);
    return `
      <div class="stage-focus">
        <span class="eyebrow-quiet">第一步 · 直觉预测</span>
        <h1 class="focus-title">${formatInlineCode(lesson.question)}</h1>

        <div class="cmd-specimen">
          <div class="cmd-code">
            <span class="cmd-prompt">$</span>
            <span>${esc(lesson.example)}</span>
            ${lesson.missingSlot ? `<span class="cmd-missing">缺少 ${esc(lesson.missingSlot)}</span>` : ""}
          </div>
          <span class="cmd-context">${esc(lesson.tag)}</span>
        </div>

        ${renderChoices(lesson.choices, ans.predict, false, null, "pickPredict")}

        ${ans.hint ? `
          <div class="whisper-note tone-amber">
            <strong>思考线索</strong>
            ${formatInlineCode(lesson.hint)}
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
        <h1 class="focus-title">${esc(lesson.activity)}</h1>
        <p class="prose-lead">切换下方状态参数，直观观察 Redis 内部缓冲区与门禁的即时变化。</p>

        ${renderLessonExperiment(n)}

        <div class="stage-actions">
          <button id="backToPredictBtn" class="btn-quiet" data-act="setStage:predict">← 返回预测</button>
          <button id="toExplainBtn" class="btn-primary btn-accent" data-act="setStage:explain">对照真实源码 →</button>
        </div>
      </div>
    `;
  }

  if (beat === "explain") {
    const guessed = Number.isInteger(ans.predict);
    const hit = guessed && ans.predict === lesson.correct;
    const srcObj = SOURCES[lesson.more];
    const rumor = lesson.rumorBranch ? RUMOR_BRANCHES[lesson.rumorBranch] : null;

    return `
      <div class="stage-focus">
        <span class="eyebrow-quiet">第三步 · 源码印证</span>
        <h1 class="focus-title">${formatInlineCode(lesson.question)}</h1>

        <div class="takeaway-card">
          <div class="takeaway-head">
            ${guessed ? (hit ? "✓ 你的初始直觉命中了 Redis 的真实设计" : "对照源码：看看 Redis 实际是如何取舍的") : "Redis 7.2.4 核心机制"}
          </div>
          <p class="takeaway-body">${formatInlineCode(lesson.why)}</p>
        </div>

        ${renderCodeWindow(lesson.more, true)}

        ${srcObj?.deepNote ? `
          <details class="deep-disclosure">
            <summary>
              <span>展开底层设计巧思 (${esc(srcObj.symbol)})</span>
              ${icon("down", 15)}
            </summary>
            <p>${formatInlineCode(srcObj.deepNote)}</p>
          </details>
        ` : ""}

        ${rumor ? `
          <button id="rumor-btn-${rumor.id}" class="rumor-link" data-act="openRumorSheet:${rumor.id}">
            <span>${esc(rumor.rumorQuestion)}</span>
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
  const isChecked = !!ans.checked;
  const isOk = ans.challenge === lesson.answer;
  return `
    <div class="stage-focus">
      <span class="eyebrow-quiet">第四步 · 迁移验证</span>
      <h1 class="focus-title">${formatInlineCode(lesson.challenge)}</h1>

      ${renderChoices(lesson.variants, ans.challenge, isChecked, lesson.answer, "pickChallenge")}

      ${isChecked ? `
        <div class="whisper-note ${isOk ? "tone-accent" : ""}">
          <strong>${isOk ? "✓ 回答正确 · 已点亮本节掌握印记" : "再核对一下这一层的职责边界"}</strong>
          ${formatInlineCode(lesson.reason)}
        </div>
      ` : ""}

      <div class="stage-actions">
        ${isChecked ? `
          <button id="retryChallengeBtn" class="btn-quiet" data-act="retryChallenge">重做本题</button>
          <button id="nextLessonBtn" class="btn-primary btn-accent" data-act="nextLesson">
            ${n === 7 ? "进入终章推演 →" : `下一节：${QUEST_COURSE[n + 1].title} →`}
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
  const allSelected = TRIPLET_CASES.every(c => {
    const t = state.triplets[c.id] || {};
    return t.func && t.outcome;
  });

  return `
    <div class="stage-focus">
      <span class="eyebrow-quiet">终章收官 · 全链路因果对齐</span>
      <h1 class="focus-title">三条相似的异常请求，分别在哪一层被谁拦下？</h1>
      <p class="prose-lead">将每条命令的「实际拦截函数」与「最终响应副作用」配对，贯通整条请求主线。</p>

      <div class="finale-list">
        ${TRIPLET_CASES.map((c, idx) => {
          const cur = state.triplets[c.id] || { func: "", outcome: "" };
          const solved = state.tripletChecked && cur.func === c.correctFunc && cur.outcome === c.correctOutcome;
          return `
            <div class="finale-card ${solved ? "solved" : ""}">
              <div class="finale-cmd">$ ${esc(c.command)}</div>
              <div class="finale-ctx">${esc(c.context)}</div>
              <div class="finale-selects">
                <select id="triplet-fn-${idx}" class="clean-select" data-triplet="${c.id}:func" aria-label="${esc(c.command)} 拦截函数" ${state.tripletLocked ? "disabled" : ""}>
                  ${TRIPLET_FUNC_OPTIONS.map((opt, i) => `
                    <option value="${i === 0 ? "" : esc(opt)}" ${cur.func === opt ? "selected" : ""}>${esc(opt)}</option>
                  `).join("")}
                </select>
                <select id="triplet-out-${idx}" class="clean-select" data-triplet="${c.id}:outcome" aria-label="${esc(c.command)} 运行结果" ${state.tripletLocked ? "disabled" : ""}>
                  ${TRIPLET_OUTCOME_OPTIONS.map((opt, i) => `
                    <option value="${i === 0 ? "" : esc(opt)}" ${cur.outcome === opt ? "selected" : ""}>${esc(opt)}</option>
                  `).join("")}
                </select>
              </div>
            </div>
          `;
        }).join("")}
      </div>

      ${state.tripletChecked ? `
        <div class="whisper-note ${state.tripletLocked ? "tone-accent" : "tone-amber"}">
          <strong>${state.tripletLocked ? "✓ 全链路因果推演全部命中！" : "还有配对未对准"}</strong>
          ${state.tripletLocked
            ? "你已完整贯通 Redis 从非阻塞连接、RESP 定长切片、命令表查表、双层参数校验到非阻塞回复写出的核心脉络。"
            : "提示：区分框架层数量校验（commandCheckArity）、命令层选项解析（parseExtendedStringArgumentsOrReply）与存在性门禁（setGenericCommand）。"}
        </div>
      ` : ""}

      <div class="stage-actions">
        <button id="finaleMapBtn" class="btn-quiet" data-act="page:map">查看完整认知地图</button>
        ${state.tripletLocked ? `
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
  const isOpen = state.drawerOpen && state.sourceStack.length > 0;
  root.classList.toggle("open", isOpen);
  root.setAttribute("aria-hidden", String(!isOpen));
  document.body.classList.toggle("drawer-open", isOpen);

  if (!isOpen) {
    root.innerHTML = "";
    return;
  }

  const activeId = state.sourceStack[state.sourceStack.length - 1];
  const s = SOURCES[activeId];
  if (!s) return;

  root.innerHTML = `
    <div class="drawer-backdrop" data-act="closeDrawer"></div>
    <div class="drawer-panel" role="dialog" aria-modal="true" aria-label="源码调用栈抽屉">
      <div class="drawer-top">
        <div class="stack-crumbs" aria-label="调用栈路径">
          ${state.sourceStack.map((id, idx) => `
            <button id="crumb-${idx}" class="crumb-btn ${idx === state.sourceStack.length - 1 ? "active" : ""}" data-act="popStack:${idx}">
              ${esc(SOURCES[id]?.symbol || id)}
            </button>
          `).join('<span style="color:var(--text-tertiary);font-size:0.75rem">›</span>')}
        </div>
        <button id="closeDrawerBtn" class="icon-circle" data-act="closeDrawer" aria-label="关闭源码抽屉">
          ${icon("close", 18)}
        </button>
      </div>

      <div class="drawer-body">
        <p style="font-size:0.93rem;line-height:1.68;color:var(--text-secondary);margin-bottom:16px">
          ${formatInlineCode(s.desc)}
        </p>

        ${renderCodeWindow(activeId, false)}

        ${(s.calls && s.calls.length) ? `
          <div style="margin-top:20px">
            <div style="font-size:0.78rem;font-weight:600;color:var(--text-tertiary);margin-bottom:8px">继续顺着调用链追踪</div>
            <div class="callee-list">
              ${s.calls.filter(c => SOURCES[c.to]).map(c => `
                <button id="callee-${c.to}" class="callee-btn" data-act="pushStack:${c.to}">
                  <div>
                    <code style="font-size:0.84rem;font-weight:600;color:var(--text)">${esc(SOURCES[c.to].symbol)}</code>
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

/* ==================== LIGHTWEIGHT SHEETS (CHAPTER PICKER / RUMOR / MOBILE NODE) ==================== */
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
  openSheet(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
      <h2 id="sheetTitle" style="font-size:1.08rem;font-weight:660">一条命令的旅程</h2>
      <button id="closeSheetBtn" class="icon-circle" data-act="closeSheet" aria-label="关闭">${icon("close", 18)}</button>
    </div>
    <p style="font-size:0.84rem;color:var(--text-tertiary)">已独立验证 ${state.verified.length} / 7 节</p>

    <div class="chapter-sheet-list">
      ${PART_IDS.map(i => {
        const isVer = state.verified.includes(i);
        const isCur = state.current === i;
        return `
          <button id="sheet-chap-${i}" class="chapter-sheet-row ${isCur ? "active" : ""}" data-act="pickChapter:${i}">
            <span><code style="margin-right:8px;opacity:0.7">${pad2(i)}</code>${esc(QUEST_COURSE[i].title)}</span>
            <span style="font-size:0.82rem;color:${isVer ? "var(--accent)" : "var(--text-tertiary)"}">${isVer ? "✓ 已验证" : isCur ? "当前" : ""}</span>
          </button>
        `;
      }).join("")}
      <button id="sheet-chap-8" class="chapter-sheet-row ${state.current === 8 ? "active" : ""}" data-act="pickChapter:8">
        <span><code style="margin-right:8px;opacity:0.7">08</code>终章 · 全链路因果推演</span>
        <span style="font-size:0.82rem;color:${state.tripletLocked ? "var(--accent)" : "var(--text-tertiary)"}">${state.tripletLocked ? "✓ 已完成" : ""}</span>
      </button>
    </div>

    <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
      <button id="resetProgressBtn" class="btn-quiet" style="font-size:0.82rem;color:var(--text-tertiary);padding:0 8px;height:32px" data-act="resetAll">重置学习进度</button>
      <button class="btn-outline" style="height:34px" data-act="closeSheet">完成</button>
    </div>
  `);
}

function showRumorSheet(branchId) {
  const b = RUMOR_BRANCHES[branchId];
  if (!b) return;
  if (!state.exploredRumors.includes(branchId)) {
    state.exploredRumors.push(branchId);
    saveState();
  }
  openSheet(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
      <span class="eyebrow-quiet" style="color:var(--amber);margin:0">支线探秘 · ${esc(b.code)}</span>
      <button class="icon-circle" data-act="closeSheet" aria-label="关闭">${icon("close", 18)}</button>
    </div>
    <h2 id="sheetTitle" style="font-size:1.12rem;font-weight:660;margin-bottom:10px">${esc(b.title)}</h2>
    <p style="font-size:0.92rem;line-height:1.68;color:var(--text-secondary);margin-bottom:18px">${esc(b.summary)}</p>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="btn-quiet" data-act="closeSheet">关闭</button>
      <button class="btn-primary btn-accent" style="margin-left:0;height:38px;padding:0 16px;font-size:0.86rem" data-act="openFromSheet:${b.src}">查看 C 源码 →</button>
    </div>
  `);
}

function showMobileNodeSheet(nodeId) {
  const node = CLEAN_MAP_NODES.find(n => n.id === nodeId);
  if (!node) return;
  state.selectedAtlasNode = nodeId;
  openSheet(`
    <div style="display:flex;justify-content:flex-end;margin-bottom:-8px">
      <button class="icon-circle" data-act="closeSheet" aria-label="关闭">${icon("close", 18)}</button>
    </div>
    <div id="sheetTitle">${renderInspectorContent(node)}</div>
  `);
}

/* ==================== RENDER & EVENT DISPATCH ==================== */
function render(preserveScroll = false) {
  applyTheme();
  renderTopbar();
  $("#content").innerHTML = state.page === "map" ? renderAtlasPage() : renderLearningView();
  renderDrawer();
  if (!preserveScroll) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

function openSourceStack(srcId) {
  if (!SOURCES[srcId]) return;
  state.sourceStack = [srcId];
  state.drawerOpen = true;
  renderDrawer();
}

document.addEventListener("click", e => {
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
      state.page = arg;
      saveState();
      render();
      break;

    case "toggleTheme":
      state.theme = state.theme === "dark" ? "light" : "dark";
      saveState();
      applyTheme();
      renderTopbar();
      break;

    case "openChapters":
      showChapterSheet();
      break;

    case "closeSheet":
      closeSheet();
      break;

    case "pickChapter":
      closeSheet();
      state.page = "learn";
      state.current = Number(arg);
      if (state.current < 8 && !state.steps[state.current]) {
        state.steps[state.current] = "predict";
      }
      saveState();
      render();
      break;

    case "gotoLesson":
      closeSheet();
      state.page = "learn";
      state.current = Number(arg);
      if (state.current < 8 && !state.steps[state.current]) {
        state.steps[state.current] = "predict";
      }
      saveState();
      render();
      break;

    case "setStage":
      state.steps[state.current] = arg;
      saveState();
      render();
      break;

    case "pickPredict": {
      const idx = Number(arg);
      state.answers[state.current] = { ...(state.answers[state.current] || {}), predict: idx };
      saveState();
      render(true);
      break;
    }

    case "toggleHint": {
      const cur = state.answers[state.current] || {};
      state.answers[state.current] = { ...cur, hint: !cur.hint };
      saveState();
      render(true);
      break;
    }

    case "arityCmd":
      state.arityCmd = arg;
      saveState();
      render(true);
      break;

    case "designPick":
      state.designChoice = Number(arg);
      saveState();
      render(true);
      break;

    case "lessonExp": {
      const [partStr, stepStr] = arg.split(":");
      state.lessonExp[Number(partStr)] = Number(stepStr);
      saveState();
      render(true);
      break;
    }

    case "toggleNxExists":
      state.nxKeyExists = !state.nxKeyExists;
      saveState();
      render(true);
      break;

    case "toggleNxKeepTtl":
      state.nxKeepTtl = !state.nxKeepTtl;
      saveState();
      render(true);
      break;

    case "pickChallenge": {
      const idx = Number(arg);
      state.answers[state.current] = { ...(state.answers[state.current] || {}), challenge: idx };
      saveState();
      render(true);
      break;
    }

    case "submitChallenge": {
      const n = state.current;
      const lesson = QUEST_COURSE[n];
      const cur = state.answers[n] || {};
      if (!Number.isInteger(cur.challenge)) return;
      const ok = cur.challenge === lesson.answer;
      state.answers[n] = { ...cur, checked: true };
      if (!state.done.includes(n)) state.done.push(n);
      if (ok && !cur.retried && !state.verified.includes(n)) {
        state.verified.push(n);
      }
      saveState();
      render(true);
      break;
    }

    case "retryChallenge": {
      const n = state.current;
      const cur = state.answers[n] || {};
      state.answers[n] = { ...cur, challenge: undefined, checked: false, retried: true };
      saveState();
      render(true);
      break;
    }

    case "nextLesson": {
      const next = Math.min(8, state.current + 1);
      state.current = next;
      if (next < 8 && !state.steps[next]) {
        state.steps[next] = "predict";
      }
      saveState();
      render();
      break;
    }

    case "verifyTriplets": {
      state.tripletChecked = true;
      const allOk = TRIPLET_CASES.every(c => {
        const t = state.triplets[c.id] || {};
        return t.func === c.correctFunc && t.outcome === c.correctOutcome;
      });
      state.tripletLocked = allOk;
      saveState();
      render(true);
      break;
    }

    case "open":
      openSourceStack(arg);
      break;

    case "openFromSheet":
      closeSheet();
      openSourceStack(arg);
      break;

    case "openRumorSheet":
      showRumorSheet(arg);
      break;

    case "openRumorSrc": {
      const [branchId, srcId] = arg.split(":");
      if (!state.exploredRumors.includes(branchId)) {
        state.exploredRumors.push(branchId);
        saveState();
      }
      closeSheet();
      openSourceStack(srcId);
      render(true);
      break;
    }

    case "pushStack":
      if (SOURCES[arg]) {
        const existingIdx = state.sourceStack.indexOf(arg);
        if (existingIdx !== -1) {
          state.sourceStack = state.sourceStack.slice(0, existingIdx + 1);
        } else {
          state.sourceStack.push(arg);
        }
        renderDrawer();
      }
      break;

    case "popStack":
      state.sourceStack = state.sourceStack.slice(0, Number(arg) + 1);
      renderDrawer();
      break;

    case "closeDrawer":
      state.drawerOpen = false;
      renderDrawer();
      break;

    case "selectNode":
      state.selectedAtlasNode = arg;
      saveState();
      render(true);
      break;

    case "openNodeSheet":
      showMobileNodeSheet(arg);
      break;

    case "saveAlias": {
      const input = $("#aliasInput");
      const val = (input?.value || "").trim();
      if (val) {
        state.aliases[arg] = val;
        notify("已保存节点别名");
      } else {
        delete state.aliases[arg];
        notify("已恢复默认名称");
      }
      saveState();
      closeSheet();
      render(true);
      break;
    }

    case "resetAll":
      closeSheet();
      state = createInitialState();
      saveState();
      notify("已重置探索进度");
      render();
      break;
  }
});

document.addEventListener("input", e => {
  if (e.target.id === "scaleSlider") {
    state.designScale = Number(e.target.value);
    saveState();
    render(true);
  }
});

document.addEventListener("change", e => {
  const trip = e.target.dataset?.triplet;
  if (trip) {
    const [caseId, field] = trip.split(":");
    state.triplets[caseId] = { ...(state.triplets[caseId] || {}), [field]: e.target.value };
    state.tripletChecked = false;
    saveState();
    render(true);
  }
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape" && state.drawerOpen) {
    state.drawerOpen = false;
    renderDrawer();
    return;
  }
  if (e.target.matches("input, textarea, select")) return;
  if ((e.key === "s" || e.key === "S") && state.page === "learn" && state.current < 8) {
    e.preventDefault();
    if (state.drawerOpen) {
      state.drawerOpen = false;
      renderDrawer();
    } else {
      openSourceStack(QUEST_COURSE[state.current].src);
    }
  }
});

render();
