/* CodeQuest · Redis 7.2.4 Active Exploration Platform (GPT CodeQuest × Gemini CodeWilds Fusion)
 * Main Controller: Guided Workspace, Matuschak Sliding Call-Stack Drawer, Obra Dinn Triplet Lock-In & AI Memory Compiler
 */

const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad2 = n => String(n).padStart(2, "0");
const STORAGE_KEY = "codequest-fusion-redis-724-v2";
const PART_IDS = [1, 2, 3, 4, 5, 6, 7];

function createPresetState(mode = "demo") {
  const base = {
    page: "learn",
    current: mode === "empty" ? 1 : 5,
    done: mode === "empty" ? [] : mode === "master" ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4],
    verified: mode === "empty" ? [] : mode === "master" ? [1, 2, 3, 4, 5, 6, 7] : [2, 4],
    steps: {},
    answers: {},
    marks: mode === "empty" ? [] : [4, 5],
    aliases: mode === "empty" ? {} : {
      n2: "RESP 定长防空格切片器",
      n4: "O(1) 命令元数据总表",
      n5: "Arity 负号下限卫兵"
    },
    pinnedCoords: {},
    exploredRumors: mode === "master" ? ["r_rehash", "r_acl", "r_expire"] : [],
    exploredDarkParts: mode === "master" ? [1, 2, 3, 4, 5, 6, 7] : [2],
    summaries: mode === "empty" ? [] : [
      {
        ids: ["process", "lookup", "dict", "struct"],
        text: "processCommand 通过 lookupCommandLogic 对 server.commands 做大小写无关哈希检索，O(1) 取回含 proc 与 arity 的 redisCommand 元数据。"
      }
    ],
    notes: [
      {
        part: 5,
        text: "个人待验证猜想：MULTI 事务模式下如果发了 SET k (缺参数)，是不是也要等到 EXEC 时才报错？（注：尚未查源码核实）",
        hypothesis: true
      }
    ],
    logs: mode === "empty" ? [] : [
      { kind: "发现", part: 4, src: "struct", title: "定位了命令表元数据驱动中心", text: "struct redisCommand 将处理函数指针 proc 与数量契约 arity 聚合在一处，新增命令无需改动分发主干。" },
      { kind: "误解修正", part: 2, src: "argv", title: "修正了空格分词直觉", text: "RESP 批量字符串靠 $N 字节长度前缀定长读取，\"Alice Chen\" 中的空格不会拆成两个 argv 元素。" }
    ],
    logFilter: "全部",
    compact: false,
    theme: "dark",
    fontSize: 100,
    still: false,
    spoilerShield: true,
    unblurred: {},

    /* Cognitive Atlas State */
    atlasZoomLevel: "Z1",
    atlasScale: 1,
    atlasPan: { x: 0, y: 0 },
    atlasTime: 2,
    selectedAtlasNode: "n5",
    selectedZ0: "m_srv",

    /* Mechanism Labs State */
    labTab: 0,
    lessonExp: {},
    nxKeyExists: true,
    nxHadTtl: true,
    nxKeepTtl: false,
    arityLab: { cmd: "SET", count: 3, trailingEx: false },
    pulseLab: {
      cmdInput: 'SET user:42 "Alice Chen" NX EX 60',
      step: 2,
      playing: false,
      flags: { aclDeny: false, multiMode: false, partialWrite: false },
      db: {
        "user:42": { val: "Bob", ttl: "120s" },
        "site:mode": { val: "production", ttl: null }
      }
    },
    rehashLab: {
      ht0: [["cmd:set", "cmd:get"], [], ["user:42"], ["lock:99"]],
      ht1: [[], [], [], [], [], [], [], []],
      rehashidx: 0,
      seq: 1,
      note: "扩容刚启动：ht[0] (4 桶) -> ht[1] (8 桶)，游标 rehashidx = 0。点击「步进 dictRehash(d, 1)」观察单步分摊迁移！"
    },
    designLab: { scale: 240, choice: 3 },
    lensIdx: 0,

    /* Part 8 Finale & Obra Dinn Triplet Lock-In State */
    puzzleOrder: mode === "master" ? [0, 1, 2, 3, 4, 5] : [],
    puzzleChecked: mode === "master",
    triplets: mode === "master"
      ? {
          case_arity: { func: "commandCheckArity (server.c)", outcome: "未进 setCommand；回写 -ERR wrong number of arguments，db[0] 无变更" },
          case_syntax: { func: "parseExtendedStringArgumentsOrReply (t_string.c)", outcome: "过了 Arity 关但在选项解析早退；回写 -ERR syntax error，db[0] 无变更" },
          case_nx: { func: "setGenericCommand (t_string.c)", outcome: "过了选项解析但在 NX 门禁早退；回写 $-1 (nil)，保留旧值且不刷 dirty" }
        }
      : {
          case_arity: { func: "", outcome: "" },
          case_syntax: { func: "", outcome: "" },
          case_nx: { func: "", outcome: "" }
        },
    tripletLocked: mode === "master",
    tripletTried: false,

    /* AI Memory Compiler State */
    compilerTab: 0,
    mcpToolIdx: 0
  };
  return base;
}

let state;
let memoryOnly = false;
try {
  state = JSON.parse(localStorage.getItem(STORAGE_KEY));
} catch {}
if (!state || !state.pulseLab || !state.triplets) {
  state = createPresetState("demo");
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    memoryOnly = true;
  }
}

function addUnique(arr, val) {
  if (!arr.includes(val)) arr.push(val);
}

function addLog(kind, title, text, part, src) {
  if (state.logs.some(x => x.title === title && x.text === text)) return;
  state.logs.unshift({ kind, title, text, part, src });
}

let toastTimer = null;
function notify(msg) {
  const box = $("#toast");
  if (!box) return;
  clearTimeout(toastTimer);
  box.textContent = msg;
  box.className = "show";
  toastTimer = setTimeout(() => { box.className = ""; }, 2600);
}

function tagCodeTerms(text) {
  return esc(text).split(/(`[^`]+`)/g).map(seg => {
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
      return `<code>${seg.slice(1, -1)}</code>`;
    }
    return seg.replace(
      /\b(SET|GET|DEL|MSET|NX|XX|EX|PX|KEEPTTL|MULTI|EXEC|arity|argc|argv|querybuf|bufpos|sentlen|rehashidx|createClient|readQueryFromClient|processInputBuffer|processMultibulkBuffer|aeApiPoll|aeProcessEvents|lookupCommand|lookupCommandLogic|redisCommand|processCommand|commandCheckArity|ACLCheckAllPerm|call|setCommand|parseExtendedStringArgumentsOrReply|setGenericCommand|setKey|addReply|connWrite|dictRehash|activeExpireCycle|shared\.ok|server\.commands)\b/g,
      "<code>$1</code>"
    );
  }).join("");
}

function partTitle(n) {
  return QUEST_COURSE[n]?.title || "终章整合推演";
}

function syntaxHighlightC(line) {
  return esc(line).replace(
    /(\/\*.*?\*\/|&quot;.*?&quot;|&#39;[^&]*?&#39;|&(?:amp|lt|gt|#39|quot);|\b(?:if|else|return|while|for|void|int|unsigned|long|struct|uint64_t|sds|robj|client|dict|NULL|break|continue|define)\b|\b[A-Za-z_]\w*(?=\()|\b\d+\b)/g,
    tok => {
      if (/^&(?:amp|lt|gt|#39|quot);$/.test(tok)) return tok;
      const cls = tok.startsWith("/") ? "comm"
        : (tok.startsWith("&quot;") || tok.startsWith("&#39;")) ? "str"
        : /^\d/.test(tok) ? "num"
        : /^(if|else|return|while|for|void|int|unsigned|long|struct|uint64_t|sds|robj|client|dict|NULL|break|continue|define)$/.test(tok) ? "kw"
        : "fn";
      return `<span class="${cls}">${tok}</span>`;
    }
  );
}

function renderCodeSnippet(id, showExpandBtn = false) {
  const s = SOURCES[id];
  if (!s) return "";
  return `
    <section class="snippet">
      <div class="snippet-head">
        <span style="display:inline-flex;align-items:center;gap:7px">
          ${icon("file", 15)}
          <code>${esc(s.file)} · L${s.start}–${s.end}</code>
          <span class="badge mono" style="font-size:0.69rem;padding:1px 6px">${esc(s.hash)}</span>
        </span>
        <span style="display:inline-flex;align-items:center;gap:8px">
          <span class="smallcap" style="font-size:0.74rem">${esc(s.basis)}</span>
          ${showExpandBtn ? `<button class="link" style="min-height:24px;font-size:0.8rem;color:var(--sky)" data-act="open:${id}">${icon("code", 14)} 在 Matuschak 抽屉深挖</button>` : ""}
        </span>
      </div>
      <div class="source-body" tabindex="0" aria-label="${esc(s.symbol)} 源码片段">
        <pre>${s.lines.map((ln, idx) => {
          const lineNo = s.start + idx;
          const hi = s.hi.includes(lineNo) ? "hi" : "";
          return `<span class="line ${hi}"><i>${lineNo}</i><code>${syntaxHighlightC(ln)}</code></span>`;
        }).join("")}</pre>
      </div>
    </section>
  `;
}

/* ==================== TOP HEADER ==================== */
function renderHeader() {
  const remainingRumors = 3 - state.exploredRumors.length;
  const navItems = [
    ["learn", "探索学习", "compass", ""],
    ["map", "认知地图", "map", remainingRumors > 0 ? `?${remainingRumors}` : ""],
    ["lab", "机制实验室", "lab", ""],
    ["log", "发现日志", "journal", ""],
    ["compiler", "AI 记忆", "cpu", ""]
  ];

  $("#header").innerHTML = `
    <div class="top-inner wrap">
      <div class="brand-group">
        <button class="brand" id="navBrandHub" data-act="hub" title="返回 Redis 探索大厅">
          ${BRAND_COMPASS_SVG}
          <span>CodeQuest</span>
        </button>
        <span class="bar"></span>
        <button class="repo-btn" id="repoMenuBtn" data-act="projectMenu" aria-label="仓库快照与三环准备范围">
          ${REDIS_LOGO_SVG}
          <span>Redis 7.2.4</span>
          ${icon("down", 14)}
        </button>
      </div>

      <nav class="main-nav" aria-label="核心功能导航">
        ${navItems.map(([id, label, ic, badge]) => `
          <button id="tab-${id}" class="${state.page === id ? "active" : ""}" data-act="page:${id}" ${state.page === id ? 'aria-current="page"' : ""}>
            ${icon(ic, 17)}
            <span>${label}</span>
            ${badge ? `<span class="nav-badge">${esc(badge)}</span>` : ""}
          </button>
        `).join("")}
      </nav>

      <div class="tools">
        <button class="kbd-search" id="globalSearchBtn" data-act="search" title="全局搜索课程、C 符号与笔记 (⌘K)">
          ${icon("search", 15)}
          <span>搜索</span>
          <kbd>⌘K</kbd>
        </button>
        <button class="iconbtn ${state.spoilerShield ? "active-toggle" : ""}" id="spoilerToggleBtn" data-act="toggleSpoiler" title="${state.spoilerShield ? "反剧透磨砂遮罩已开启（点击切换速览模式）" : "当前为速览模式（点击开启反剧透磨砂遮罩）"}" aria-label="切换反剧透磨砂遮罩">
          ${icon(state.spoilerShield ? "eyeOff" : "eye", 18)}
        </button>
        <button class="iconbtn" id="themeToggleBtn" data-act="toggleTheme" title="切换深色制图 / 浅色羊皮图纸蓝图主题" aria-label="切换深浅主题">
          ${icon(state.theme === "light" ? "moon" : "sun", 18)}
        </button>
        <button class="iconbtn" id="settingsBtn" data-act="settings" title="学习设置与起点切换" aria-label="学习设置">
          ${icon("settings", 18)}
        </button>
        <button class="profile-pill" id="profileBtn" data-act="profile" title="查看六维认知档案与独立验证证据">
          ${icon("verified", 16)}
          <span>${state.verified.length}/7 验证</span>
        </button>
      </div>
    </div>
  `;
}

/* ==================== HERO & MINI-HERO ==================== */
function renderHero() {
  return `
    <section class="hero">
      <div class="hero-art">${HERO_SUMMIT_SVG}</div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <div class="eyebrow">${icon("route", 16)} 主线 01 · 行为驱动探索</div>
        <span class="snap-tag">三环就绪 · ${REDIS_SNAPSHOT.commit}</span>
      </div>
      <h1>一条命令的旅程</h1>
      <p>从客户端敲下 <code>SET name Alice</code> 到收到 <code>+OK\\r\\n</code>，在真实 Redis 7.2.4 源码中推理、实验并拓印你的认知领地。</p>
      <div class="progressline">
        <span class="progress" aria-hidden="true"><i style="width:${(state.done.length / 7) * 100}%"></i></span>
        <span>课程完成 <b style="color:#fff">${state.done.length}</b> / 7 节</span>
        <span class="bar" style="background:rgba(255,255,255,0.24)"></span>
        <button data-act="profile">${icon("verified", 16)} <b style="color:#82e4bc">${state.verified.length}</b> 项迁移能力已独立验证</button>
        <span class="bar" style="background:rgba(255,255,255,0.24)"></span>
        <button data-act="page:map">${icon("map", 16)} ${Object.keys(state.aliases).length} 处个人印刻别名</button>
      </div>
    </section>
  `;
}

function renderMiniHero() {
  return `
    <div class="minihero">
      <div class="minihero-left">
        <button class="link" style="color:var(--mint);font-weight:600" data-act="hub">${icon("route", 16)} 主线 01：一条命令的旅程</button>
        <span>/</span>
        <span style="color:var(--text-soft);font-weight:560">${state.current === 8 ? "终章整合：三联因果推演" : `Part ${pad2(state.current)} · ${partTitle(state.current)}`}</span>
        <span class="snap-tag">三环就绪 · ${REDIS_SNAPSHOT.commit}</span>
      </div>
      <div class="minihero-right">
        <span class="progress" style="width:96px;height:5px"><i style="width:${(state.done.length / 7) * 100}%"></i></span>
        <button class="link" data-act="profile">完成 ${state.done.length}/7 · 独立验证 <b style="color:var(--mint)">${state.verified.length}</b></button>
      </div>
    </div>
  `;
}

/* ==================== VIEW 1: PROJECT HUB (探索大厅) ==================== */
function renderHubPage() {
  const cur = Math.min(state.current, 7);
  const lesson = QUEST_COURSE[cur];
  return `
    ${renderHero()}
    <div class="panel hub-box">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div class="eyebrow">${icon("compass", 17)} 主动教学导演 · 推荐下一站</div>
        <span class="badge mint">无需自行规划 Quest · 已恢复上次思考锚点</span>
      </div>
      <h2 style="font-size:1.48rem;margin:12px 0 8px">${state.current === 8 ? "终章挑战：重建执行路径并完成《奥伯拉丁》三联因果锁死" : tagCodeTerms(lesson.question)}</h2>
      <p class="lede" style="margin-bottom:20px">${tagCodeTerms(cur > 1 ? QUEST_COURSE[cur - 1].next : lesson.hint)}</p>
      <div class="actions">
        <button class="primary" data-act="page:learn">${icon("compass", 17)} 继续上次的探索 (Part ${pad2(state.current)})</button>
        <button class="secondary" data-act="page:lab">${icon("lab", 17)} 打开全链路活水脉冲台</button>
        <button class="soft" data-act="open:${lesson.src}">${icon("code", 16)} 直接审阅本节 C 源码证据</button>
      </div>
    </div>

    <div class="shortcuts">
      <button class="panel" data-act="page:map">${icon("map", 20)} <div><div style="text-align:left">迷雾认知地图</div><small style="color:var(--dim);font-weight:450">Z0-Z2 缩放 · 拖拽锁定 · 时间机器</small></div></button>
      <button class="panel" data-act="page:lab">${icon("lab", 20)} <div><div style="text-align:left">机制实验室</div><small style="color:var(--dim);font-weight:450">自定义命令字节流 &amp; 内存快照</small></div></button>
      <button class="panel" data-act="page:log">${icon("journal", 20)} <div><div style="text-align:left">发现日志</div><small style="color:var(--dim);font-weight:450">自动沉淀证据与误解修正</small></div></button>
      <button class="panel" data-act="page:compiler">${icon("cpu", 20)} <div><div style="text-align:left">AI 记忆编译器</div><small style="color:var(--dim);font-weight:450">导出 AGENTS.md 与本地 MCP</small></div></button>
    </div>

    <h2 style="font-size:1.18rem;margin:26px 0 12px">高信息气味未解传闻（支线侦探调查）</h2>
    <div class="sidegrid">
      ${Object.values(RUMOR_BRANCHES).map(b => `
        <button class="rumor-banner" style="margin-top:0" data-act="branch:${b.id}">
          ${icon("branch", 20)}
          <div style="flex:1">
            <span style="font:600 0.75rem var(--mono)">${esc(b.code)} · ${esc(b.scent)}</span>
            <strong>${esc(b.rumorQuestion)}</strong>
          </div>
          ${icon("right", 18)}
        </button>
      `).join("")}
    </div>
  `;
}

/* ==================== VIEW 2: GUIDED LEARNING WORKSPACE (探索学习) ==================== */
function renderPathSpine() {
  return `
    <div class="panel paths">
      <div class="path-head">
        <h2>探索路径</h2>
        <button class="iconbtn" data-act="collapseSpine" title="收起侧栏">${icon("panel", 17)}</button>
      </div>
      <div class="path-list">
        ${PART_IDS.map(n => {
          const isCur = state.current === n;
          const isDone = state.done.includes(n);
          const isVer = state.verified.includes(n);
          const hasDark = QUEST_COURSE[n].darkCount > 0 && !state.exploredDarkParts.includes(n);
          return `
            <button class="path-row ${isCur ? "current" : ""} ${isDone ? "past" : ""}" data-act="lesson:${n}" ${isCur ? 'aria-current="step"' : ""}>
              <span class="node-dot">${isCur ? "<i></i>" : isDone ? "✓" : n}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(partTitle(n))}</span>
              <span class="path-meta">
                ${isVer ? `<span title="已独立通过迁移验证" style="color:var(--mint)">${icon("verified", 14)}</span>` : ""}
                ${hasDark ? `<span class="dark-star" title="尚有暗流分支未探明">*</span>` : ""}
              </span>
            </button>
          `;
        }).join("")}
      </div>
      <div class="path-foot">
        <button class="${state.current === 8 ? "selected" : ""}" data-act="lesson:8">
          ${icon("flag", 17)}
          <span>终章：三联因果锁死</span>
          <span style="margin-left:auto">${state.tripletLocked ? "✓" : icon("right", 15)}</span>
        </button>
      </div>
    </div>
  `;
}

function renderLearningPage() {
  const n = state.current;
  const stage = state.steps[n] || "predict";
  const showFullHero = n < 8 && stage === "predict";

  return `
    ${showFullHero ? renderHero() : renderMiniHero()}
    <div class="workspace ${state.compact ? "compact" : ""}">
      <aside>${renderPathSpine()}</aside>
      <button class="mobile-path" data-act="mobilePathsModal">
        <span style="display:inline-flex;align-items:center;gap:8px">${icon("route", 17)} 探索路径</span>
        <span style="color:var(--mint);font-weight:600">${n === 8 ? "终章三联推演" : `${pad2(n)} / 07 · ${partTitle(n)}`}</span>
      </button>
      <article class="panel study" id="studyStage" tabindex="-1">
        ${n === 8 ? renderFinaleTripletChallenge() : renderQuestLesson(n, stage)}
      </article>
    </div>
    ${n < 8 ? `
      <div class="under-bar">
        <span style="display:inline-flex;align-items:center;gap:6px">
          ${icon("done", 15)}
          ${memoryOnly ? "沙箱内存模式：进度在当前会话实时保持" : "检查点已自动保存（支持键盘 1/2/3 选择，按 S 唤出 Matuschak 源码栈）"}
        </span>
        <div class="actions">
          <button class="link" data-act="tutor:0">${icon("spark", 15)} 苏格拉底导师</button>
          <button class="link" data-act="pulseJump:${n}">${icon("lab", 15)} 在全链路脉冲台观察本节</button>
        </div>
      </div>
    ` : ""}
  `;
}

function renderQuestLesson(n, stage) {
  const lesson = QUEST_COURSE[n];
  const ans = state.answers[n] || {};
  const marked = state.marks.includes(n);
  const alias = state.aliases["n" + n];

  const stagesMeta = [
    ["predict", "1. 好奇与预测"],
    ["activity", "2. 动手实验"],
    ["explain", "3. 源码与遮罩解读"],
    ["challenge", "4. 迁移能力验证"]
  ];

  let bodyHtml = "";
  if (stage === "predict") {
    bodyHtml = `
      <h2 class="question">${tagCodeTerms(lesson.question)}</h2>
      <div class="console">
        <span style="color:var(--mint)">${icon("terminal", 19)}</span>
        <code><b>${esc(lesson.example.split(" ")[0])}</b>${esc(lesson.example.slice(lesson.example.split(" ")[0].length))}</code>
        ${lesson.missingSlot ? `<span class="missing-slot">缺失 ${esc(lesson.missingSlot)}</span>` : ""}
        <span class="context-label">${icon("warning", 14)} ${esc(lesson.tag)}</span>
      </div>
      ${renderChoiceList(lesson.choices, ans.predict, false, null)}
      ${ans.hint ? `<div class="feedback warn">${icon("idea", 20)}<div><strong>给你一条低剧透线索</strong><p>${tagCodeTerms(lesson.hint)}</p></div></div>` : ""}
      <div class="row-foot">
        <div class="actions">
          <button class="hint-btn" data-act="toggleHint">${icon("idea", 16)} ${ans.hint ? "收起线索" : "给我提示"}</button>
          <button class="link" data-act="predictUnknown">我不确定，直接去实验</button>
          <button class="link" data-act="setStage:explain">跳过预测看源码</button>
        </div>
        <button class="primary" data-act="setStage:activity">${icon("lab", 17)} 动手实验验证</button>
      </div>
    `;
  } else if (stage === "activity") {
    bodyHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px">
        <h2 class="question" style="margin:0">${esc(lesson.activity)}</h2>
        <span class="badge sky">${icon("lab", 13)} 确定性教学模型 · 零在线 AI 依赖</span>
      </div>
      <p class="lede" style="margin:8px 0 16px">拨弄下方输入参数观察机制边界，对照你刚才形成的直觉假设。</p>
      <div id="lessonExpBox">${renderLessonExperiment(n)}</div>
      ${Number.isInteger(ans.predict) && ans.predict >= 0 ? `
        <div style="margin-top:16px;padding-top:12px;border-top:1px dashed var(--line);font-size:0.86rem;color:var(--dim)">
          你的初始预测：<strong style="color:var(--text-soft)">${tagCodeTerms(lesson.choices[ans.predict])}</strong>
          <span class="smallcap" style="margin-left:8px">（注：学习前预测无论对错均不计入掌握分，鼓励大胆假设）</span>
        </div>
      ` : ""}
      <div class="row-foot">
        <button class="link" data-act="setStage:predict">${icon("left", 15)} 回到预测题</button>
        <button class="primary" data-act="setStage:explain">${icon("code", 17)} 对照真实 Redis 源码</button>
      </div>
    `;
  } else if (stage === "explain") {
    const guessed = Number.isInteger(ans.predict) && ans.predict >= 0;
    const hit = guessed && ans.predict === lesson.correct;
    const srcObj = SOURCES[lesson.more];
    const shieldKey = "lesson_" + n;
    const isShielded = state.spoilerShield && !state.unblurred[shieldKey];

    bodyHtml = `
      <h2 class="question">${tagCodeTerms(lesson.question)}</h2>
      <div class="feedback ${guessed ? (hit ? "" : "neutral") : "neutral"}">
        ${icon(hit ? "done" : "info", 20)}
        <div>
          <strong>${guessed ? (hit ? "你的直觉预测命中了 Redis 的真实设计！" : "与你的初始猜想有所差异 —— 看看真实源码的取舍") : "Redis 7.2.4 的真实实现机制"}</strong>
          <p>${tagCodeTerms(lesson.why)}</p>
        </div>
      </div>

      ${renderCodeSnippet(lesson.more, true)}

      <div class="spoiler-box ${isShielded ? "shielded" : ""}">
        <div class="spoiler-content">
          <div class="eyebrow" style="margin-bottom:4px">${icon("spark", 15)} 架构师深层设计洞察 (${esc(srcObj.symbol)})</div>
          <p style="font-size:0.9rem;color:var(--text-soft);line-height:1.72">${tagCodeTerms(srcObj.deepNote)}</p>
        </div>
        ${isShielded ? `
          <div class="spoiler-mask">
            <span class="badge amber">${icon("eyeOff", 13)} 反剧透磨砂保护中</span>
            <p style="font-size:0.83rem;color:var(--text-soft);max-width:420px">先花 3 秒思考：这段代码背后还藏着什么边界巧思？</p>
            <button class="soft" data-act="unblur:${shieldKey}">${icon("eye", 15)} 掀开深层设计批注</button>
          </div>
        ` : ""}
      </div>

      ${lesson.rumorBranch ? `
        <button class="rumor-banner" data-act="branch:${lesson.rumorBranch}">
          ${icon("branch", 19)}
          <div style="flex:1">
            <span style="font:600 0.74rem var(--mono)">发现新传闻线索 · ${esc(RUMOR_BRANCHES[lesson.rumorBranch].scent)}</span>
            <strong>${esc(RUMOR_BRANCHES[lesson.rumorBranch].rumorQuestion)}</strong>
          </div>
          ${icon("right", 17)}
        </button>
      ` : ""}

      <div class="row-foot">
        <div class="actions">
          <button class="link" data-act="setStage:activity">${icon("redo", 15)} 再做一次实验</button>
          <button class="soft" data-act="open:${lesson.src}">${icon("layers", 15)} Matuschak 多层调用下钻</button>
        </div>
        <button class="primary" data-act="setStage:challenge">${icon("target", 17)} 进入新情境验证理解</button>
      </div>
    `;
  } else {
    const ok = ans.challenge === lesson.answer;
    bodyHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:10px">
        <span class="badge mint">迁移能力验证契约 · 首次无提示独立答对即点亮「已验证」护盾</span>
        <span class="smallcap">目标：${esc(lesson.goal)}</span>
      </div>
      <h2 class="question">${tagCodeTerms(lesson.challenge)}</h2>
      ${renderChoiceList(lesson.variants, ans.challenge, !!ans.checked, lesson.answer, true)}

      ${ans.clue && !ans.checked ? `
        <div class="feedback warn">${icon("idea", 19)}<div><strong>验证提示（使用提示后仍可通关，但本次不计为独立无辅助验证）</strong><p>${esc(lesson.hint)}</p></div></div>
      ` : ""}

      ${ans.checked ? `
        <div class="feedback ${ok && !ans.revealed ? "" : "neutral"}">
          ${icon(ok && !ans.revealed ? "verified" : "info", 20)}
          <div>
            <strong>${ans.revealed ? "参考答案与源码依据" : ok ? (state.verified.includes(n) ? "独立验证通过 · 已石刻印刻至认知档案！" : "判断正确！") : "再核对一下这一层的职责边界"}</strong>
            <p>${tagCodeTerms(lesson.reason)}</p>
          </div>
        </div>
        <div class="actions" style="margin:10px 0">
          ${n === 5 ? `<button class="soft" data-act="open:options">${icon("code", 15)} 核对源码证据：parseExtendedStringArgumentsOrReply</button>` : ""}
          ${n === 6 ? `<button class="soft" data-act="open:test">${icon("code", 15)} 核对官方测试证据：tests/unit/type/string.tcl</button>` : ""}
        </div>
        ${ok && !ans.revealed ? `
          <div style="margin-top:14px;padding:14px 16px;border-radius:10px;background:var(--panel-2);border:1px solid var(--line)">
            <div class="eyebrow">${icon("compass", 15)} 主动导演 · 下一站推荐</div>
            <strong style="display:block;margin-top:4px">${n === 7 ? "终章整合：重建路径与《奥伯拉丁》三联因果推演锁死" : `Part ${pad2(n + 1)} · ${partTitle(n + 1)}`}</strong>
            <p style="font-size:0.88rem;color:var(--dim);margin-top:4px">${tagCodeTerms(lesson.next)}</p>
          </div>
        ` : ""}
      ` : ""}

      <div class="row-foot">
        ${ans.checked ? `
          <div class="actions">
            <button class="link" data-act="retryChallenge">${icon("redo", 15)} 重新作答</button>
            <button class="link" data-act="page:map">${icon("map", 15)} 在认知地图查看位置</button>
          </div>
          <button class="primary" data-act="nextLesson">${icon("compass", 17)} ${n === 7 ? "进入终章三联推演" : "继续下一节探索"}</button>
        ` : `
          <div class="actions">
            <button class="hint-btn" data-act="challengeClue">${icon("idea", 16)} 提示</button>
            <button class="link" data-act="revealAnswer">直接看答案</button>
            <button class="link" data-act="nextLesson">跳过本节</button>
          </div>
          <button class="primary" data-act="submitChallenge" ${Number.isInteger(ans.challenge) ? "" : "disabled"}>${icon("check", 17)} 提交判断</button>
        `}
      </div>
    `;
  }

  return `
    <div class="question-top">
      <div class="chapter-pill">
        ${state.compact ? `<button class="iconbtn" data-act="collapseSpine" title="展开探索路径">${icon("panel", 17)}</button>` : ""}
        <b>PART ${pad2(n)}</b>
        <span>·</span>
        <span>${esc(lesson.title)}</span>
        ${alias ? `<span class="badge mint">📌 ${esc(alias)}</span>` : ""}
      </div>
      <div class="actions">
        <button class="soft" data-act="open:${lesson.src}">${icon("code", 15)} <span>源码证据栈</span></button>
        <button class="iconbtn ${marked ? "active-toggle" : ""}" data-act="toggleMark" title="${marked ? "取消收藏" : "收藏本节到日志"}" aria-pressed="${marked}">
          ${icon("bookmark", 17)}
        </button>
      </div>
    </div>

    <div class="stage-stepper" role="tablist" aria-label="学习单元四阶段">
      ${stagesMeta.map(([id, label]) => `
        <button class="stage-step ${stage === id ? "active" : ""}" data-act="setStage:${id}" role="tab" aria-selected="${stage === id}">
          ${esc(label)}
        </button>
      `).join("")}
    </div>

    ${bodyHtml}
  `;
}

function renderChoiceList(items, chosen, graded, correctIdx, isChallenge = false) {
  const actPrefix = isChallenge ? "pickChallenge" : "pickPredict";
  return `
    <div class="options" role="group">
      ${items.map((text, idx) => {
        const isPicked = chosen === idx;
        const gradeCls = graded && (idx === correctIdx || isPicked)
          ? (idx === correctIdx ? "right" : "wrong")
          : (isPicked ? "on" : "");
        return `
          <button class="choice ${gradeCls}" data-act="${actPrefix}:${idx}" aria-pressed="${isPicked}" ${graded ? "disabled" : ""}>
            <span class="letter">${"ABC"[idx]}</span>
            <span>${tagCodeTerms(text)}</span>
            <span class="radio">
              ${graded && idx === correctIdx ? icon("check", 12) : graded && isPicked ? icon("close", 12) : ""}
            </span>
          </button>
        `;
      }).join("")}
    </div>
  `;
}

/* ==================== PART 8 FINALE: PIPELINE PUZZLE + OBRA DINN TRIPLET LOCK-IN ==================== */
function renderFinaleTripletChallenge() {
  const steps = [
    ["readQueryFromClient", "networking.c · 读取套接字字节入 querybuf"],
    ["processMultibulkBuffer", "networking.c · 按 $N 长度切出 argv[]"],
    ["processCommand", "server.c · 查命令字典并校验 Arity / ACL"],
    ["call", "server.c · 计时包装并派发 proc 函数指针"],
    ["setCommand / setGenericCommand", "t_string.c · 解析选项并核验 NX/XX 门禁"],
    ["setKey → addReply → connWrite", "db.c / networking.c · 落库并经输出缓冲刷回 +OK"]
  ];
  const scrambled = [2, 5, 0, 4, 1, 3];
  const chosen = state.puzzleOrder;
  const orderOk = chosen.length === 6 && chosen.every((v, i) => v === i);

  const allTripletsFilled = TRIPLET_CASES.every(c => state.triplets[c.id]?.func && state.triplets[c.id]?.outcome);
  const correctTripletCount = TRIPLET_CASES.filter(
    c => state.triplets[c.id]?.func === c.correctFunc && state.triplets[c.id]?.outcome === c.correctOutcome
  ).length;

  return `
    <div class="question-top">
      <div class="chapter-pill">
        ${state.compact ? `<button class="iconbtn" data-act="collapseSpine">${icon("panel", 17)}</button>` : ""}
        <b>FINALE</b>
        <span>·</span>
        <span>从局部机制走向完整行为 (整合与《奥伯拉丁》三联因果锁死)</span>
      </div>
      <button class="link" data-act="resetFinale">${icon("redo", 15)} 重置终章挑战</button>
    </div>

    <h2 class="question" style="margin-top:14px">第一幕：重建一条 <code>SET name Alice</code> 的完整执行主干</h2>
    <p class="lede">按真实先后调用顺序点选 6 个核心阶段（再次点击已选卡片可撤回）：</p>

    <div class="scheme">
      ${scrambled.map(idx => {
        const pos = chosen.indexOf(idx);
        return `
          <button class="${pos >= 0 ? "picked" : ""}" data-act="togglePuzzlePiece:${idx}" ${state.puzzleChecked && orderOk ? "disabled" : ""}>
            <span class="letter" style="${pos >= 0 ? "background:var(--mint);color:var(--mint-ink);border-color:var(--mint)" : ""}">${pos >= 0 ? pos + 1 : "+"}</span>
            <div style="min-width:0">
              <code style="display:block;font-weight:650;font-size:0.88rem">${esc(steps[idx][0])}</code>
              <small style="color:var(--dim);font-size:0.76rem">${esc(steps[idx][1])}</small>
            </div>
          </button>
        `;
      }).join("")}
    </div>

    ${chosen.length ? `
      <div class="resp-stream" style="margin-top:12px">
        ${chosen.map(i => `<span class="resp-tok active">${esc(steps[i][0])}</span>`).join(`<span>${icon("right", 13)}</span>`)}
      </div>
    ` : ""}

    ${!orderOk ? `
      ${state.puzzleChecked ? `
        <div class="feedback warn">
          ${icon("warning", 19)}
          <div>
            <strong>调用链顺序还有偏差</strong>
            <p>第 ${chosen.findIndex((v, i) => v !== i) + 1} 步位置不对。提示：先从连接读入字节，切出参数后才能查表校验，最后才落库回写。</p>
          </div>
        </div>
      ` : ""}
      <div class="row-foot">
        <button class="link" data-act="page:lab">${icon("lab", 15)} 去全链路脉冲台观察顺序</button>
        <button class="primary" data-act="checkPuzzleOrder" ${chosen.length < 6 ? "disabled" : ""}>${icon("check", 16)} 核验主干顺序</button>
      </div>
    ` : `
      <div class="feedback" style="margin-top:14px">
        ${icon("done", 20)}
        <div>
          <strong>第一幕通过：6 阶段主干已贯通！</strong>
          <p>接下来进入融合自《奥伯拉丁的回归（Return of the Obra Dinn）》的<strong>三联因果推演锁死</strong>——为防止单题盲猜，只有将下方 3 组异常/边界情境的「精确拦截函数 × 状态副作用」全部对齐，石刻印章才会一次性锁死！</p>
        </div>
      </div>

      <h2 class="question" style="margin-top:22px">第二幕：《奥伯拉丁》三联因果推演册</h2>
      <div class="triplet-board">
        ${TRIPLET_CASES.map((tc, i) => {
          const cur = state.triplets[tc.id] || {};
          return `
            <div class="triplet-card ${state.tripletLocked ? "locked-stone" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                <span><span class="badge ${state.tripletLocked ? "mint" : "amber"} mono">案卷 #0${i + 1}</span> <code style="font-weight:700;margin-left:6px">${esc(tc.command)}</code></span>
                <span class="smallcap">${esc(tc.context)}</span>
              </div>
              <div class="triplet-selects">
                <div>
                  <label style="font-size:0.75rem;color:var(--dim);display:block;margin-bottom:4px">实际拦截 / 终止执行的 C 函数</label>
                  <select data-triplet-case="${tc.id}" data-triplet-field="func" ${state.tripletLocked ? "disabled" : ""}>
                    ${TRIPLET_FUNC_OPTIONS.map((opt, idx) => `<option value="${idx === 0 ? "" : esc(opt)}" ${cur.func === opt ? "selected" : ""}>${esc(opt)}</option>`).join("")}
                  </select>
                </div>
                <div>
                  <label style="font-size:0.75rem;color:var(--dim);display:block;margin-bottom:4px">客户端观测回复 &amp; 数据库状态影响</label>
                  <select data-triplet-case="${tc.id}" data-triplet-field="outcome" ${state.tripletLocked ? "disabled" : ""}>
                    ${TRIPLET_OUTCOME_OPTIONS.map((opt, idx) => `<option value="${idx === 0 ? "" : esc(opt)}" ${cur.outcome === opt ? "selected" : ""}>${esc(opt)}</option>`).join("")}
                  </select>
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>

      ${state.tripletLocked ? `
        <div class="feedback" style="margin-top:16px">
          ${icon("verified", 22)}
          <div>
            <strong>三联因果印刻锁死成功！你已彻底贯通 Redis 命令执行的分层防御架构</strong>
            <p>你准确区分了框架层 <code>commandCheckArity</code>、命令层 <code>parseExtendedStringArgumentsOrReply</code> 与业务状态层 <code>setGenericCommand</code> 三道截然不同的拦截边界。现在可前往「AI 记忆编译」导出高可信 <code>AGENTS.md</code> 与 MCP 工具！</p>
          </div>
        </div>
      ` : state.tripletTried ? `
        <div class="feedback warn" style="margin-top:16px">
          ${icon("idea", 20)}
          <div>
            <strong>当前共有 ${correctTripletCount} / 3 组因果三联完全吻合（需凑齐 3 组一次性锁死）</strong>
            <p>提示：不确定某条指令死在哪一层？打开「机制实验室 · 全链路活水脉冲台」亲手输入这三条命令跑一遍，答案一目了然！</p>
          </div>
        </div>
      ` : ""}

      <div class="row-foot">
        <button class="soft" data-act="open:process">${icon("code", 15)} 对照源码栈核查</button>
        ${state.tripletLocked
          ? `<button class="primary" data-act="page:compiler">${icon("cpu", 17)} 前往编译 AGENTS.md 与 MCP 记忆</button>`
          : `<button class="primary" data-act="verifyTriplets" ${!allTripletsFilled ? "disabled" : ""}>${icon("lock", 16)} 一次性核验并石刻锁死 (3 组)</button>`
        }
      </div>
    `}
  `;
}

/* ==================== VIEW 4: MECHANISM LAB PAGE (机制实验室) ==================== */
function renderLabPage() {
  const tabs = [
    ["全链路活水字节与内存脉冲", "terminal", "输入任意真实命令，逐步审视 RESP2 字节切片、6 层 C 函数流转、前置拦截点与 client/redisDb 实时内存快照。"],
    ["Arity 与选项双层门禁", "lab", "拖动 argc 滑块并注入孤立 EX 陷阱，直观验证为什么『参数个数够了』依然可能在下一层报语法错误。"],
    ["渐进式 Rehash 双表显微镜", "branch", "亲手触发 ht[0] -> ht[1] 双哈希表分批迁移，观察 rehashidx 游标如何避免千万级键扩容卡死单线程。"],
    ["命令表架构权衡沙盘", "layers", "站在 Redis 作者视角对比 4 种命令分发数据结构随命令规模增长的探测代价。"],
    ["因果四维透镜", "eye", "在同一条 SET 路径上无缝切换『执行流 / 数据结构变形 / 性能边界 / 架构解耦』四种审视维度。"]
  ];
  const idx = state.labTab || 0;
  const renderers = [renderPulseWorkbench, renderAritySimulator, renderRehashSimulator, renderDesignSandbox, renderCausalLens];

  return `
    <div class="page-title">
      <div>
        <div class="eyebrow">${REDIS_LOGO_SVG} Redis 7.2.4 <span>· 确定性机制实验室 (Mechanism Lab)</span></div>
        <h1>让静态源码在手中流动起来</h1>
        <p class="lede">所有实验均由确定性教学状态机实时计算（显式声明简化边界，不伪造实测延时，断网亦可流畅推演）。</p>
      </div>
      <button class="secondary" data-act="page:learn">${icon("compass", 16)} 回到主线学习</button>
    </div>

    <div class="tabbar" role="tablist">
      ${tabs.map(([name, ic], i) => `
        <button class="${i === idx ? "selected" : ""}" data-act="labTab:${i}" role="tab" aria-selected="${i === idx}">
          ${icon(ic, 16)} ${esc(name)}
        </button>
      `).join("")}
    </div>

    <section class="panel lab-main">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:6px">
        <h2>${esc(tabs[idx][0])}</h2>
        <span class="badge sky mono">Teaching Simulation · Snapshot 7.2.4</span>
      </div>
      <p class="lede" style="margin-bottom:18px">${esc(tabs[idx][2])}</p>
      <div id="labExperimentContainer">${renderers[idx]()}</div>
    </section>
  `;
}

/* ==================== VIEW 5: DISCOVERY JOURNAL (发现日志) ==================== */
function renderJournalPage() {
  const filters = ["全部", "发现", "误解修正", "源码足迹", "收藏", "个人笔记"];
  const combined = [
    ...state.notes.map((n, idx) => ({
      kind: "个人笔记",
      part: n.part,
      title: n.hypothesis ? "个人待验证假设（隔离于个人层，不混入工程约束）" : "个人理解笔记",
      text: n.text,
      noteIdx: idx
    })),
    ...state.marks.map(part => ({
      kind: "收藏",
      part,
      src: QUEST_COURSE[part]?.src,
      title: `收藏章节 · Part ${pad2(part)} ${partTitle(part)}`,
      text: QUEST_COURSE[part]?.question || ""
    })),
    ...state.logs
  ].filter(item => state.logFilter === "全部" || state.logFilter === item.kind);

  return `
    <div class="page-title">
      <div>
        <div class="eyebrow">${REDIS_LOGO_SVG} Redis 7.2.4 <span>· 探索飞船日志 (Discovery Journal)</span></div>
        <h1>发现、误解修正与个人笔记</h1>
        <p class="lede">系统自动记录你核验过的源码证据与修正过的认知偏差；个人假设与已验证事实严格分层保存。</p>
      </div>
      <button class="primary" data-act="openNoteModal">${icon("note", 16)} + 写探索笔记 / 假设</button>
    </div>

    <div class="tabbar">
      ${filters.map(f => `<button class="${state.logFilter === f ? "selected" : ""}" data-act="setLogFilter:${f}">${esc(f)}</button>`).join("")}
    </div>

    <div class="panel journal-list">
      ${combined.length ? combined.map(item => `
        <div class="journal-item">
          <div class="log-icon" style="${item.kind === "个人笔记" ? "background:var(--amber-surface);color:var(--amber)" : ""}">
            ${icon(item.kind === "个人笔记" ? "note" : item.kind === "收藏" ? "bookmark" : item.kind === "源码足迹" ? "code" : "idea", 19)}
          </div>
          <div style="flex:1;min-width:0">
            <div class="smallcap">${esc(item.kind)} · Part ${pad2(item.part || 5)} ${esc(partTitle(item.part || 5))}</div>
            <h3 style="margin:5px 0">${esc(item.title)}</h3>
            <p style="color:var(--text-soft);font-size:0.93rem;white-space:pre-wrap">${esc(item.text)}</p>
            <div class="actions" style="margin-top:10px">
              ${item.part ? `<button class="link" data-act="lesson:${item.part}">回看对应章节</button>` : ""}
              ${item.src ? `<button class="link" style="color:var(--sky)" data-act="open:${item.src}">${icon("code", 14)} 查看源码锚点</button>` : ""}
              ${item.noteIdx !== undefined ? `<button class="link" data-act="editNote:${item.noteIdx}">编辑</button><button class="link" data-act="deleteNote:${item.noteIdx}">删除</button>` : ""}
            </div>
          </div>
        </div>
      `).join("") : `
        <div style="padding:40px 16px;text-align:center;color:var(--dim)">
          当前筛选分类下暂无记录。前往主线探索或源码抽屉踏勘即可自动沉淀日志！
        </div>
      `}
    </div>
  `;
}

/* ==================== VIEW 6: AUDITED AI MEMORY COMPILER (AGENTS.md & MCP) ==================== */
function compileArtifactContent(tabIdx) {
  const verifiedParts = PART_IDS.filter(n => state.verified.includes(n));
  const unverifiedParts = PART_IDS.filter(n => !state.verified.includes(n));

  if (tabIdx === 0) {
    // AGENTS.md deterministic compilation with strict epistemic guardrails
    const lines = [
      `# ARCHITECTURE_MEMORY.md (Compiled by CodeQuest × CodeWilds)`,
      `> Repo: \`${REDIS_SNAPSHOT.repo}\` | Snapshot Tag: \`${REDIS_SNAPSHOT.tag}\` (\`${REDIS_SNAPSHOT.commit}\`)`,
      `> Epistemic Policy: 仅收录绑定真实源码行号锚点且通过理解验证的机制事实；用户未验证猜想已自动隔离剔除。`,
      ``,
      `## 1. 已验证核心执行链路与不变量 (${verifiedParts.length} / 7 Verified Mechanisms)`
    ];
    if (verifiedParts.length) {
      verifiedParts.forEach(n => {
        const q = QUEST_COURSE[n];
        const s = SOURCES[q.more];
        const alias = state.aliases["n" + n] || q.defaultAlias;
        lines.push(`- **[${alias}] (${q.title})** — \`${s.file}:L${s.start}-${s.end}\` (\`${s.symbol}\`, hash \`${s.hash}\`)`);
        lines.push(`  - 机制事实：${q.why}`);
      });
    } else {
      lines.push(`- (当前尚无独立验证通过的章节；完成章节迁移题后将自动编译入此工程约束段)`);
    }

    if (state.summaries.length) {
      lines.push(``, `## 2. 已拓印跨层调用桥接 (Verified Transitive Bridges)`);
      state.summaries.forEach(sm => {
        const chain = sm.ids.map(id => `${SOURCES[id]?.symbol}(${SOURCES[id]?.file})`).join(" -> ");
        lines.push(`- **路径**: \`${chain}\``);
        lines.push(`  - 摘要: ${sm.text.replace(/\n/g, " ")}`);
      });
    }

    lines.push(
      ``,
      `## 3. 显式声明的未探明暗流与分析边界 (Do Not Assume Coverage)`,
      `- 待验证章节 (${unverifiedParts.length}): ${unverifiedParts.map(n => `Part 0${n} ${partTitle(n)}`).join(", ") || "无（主线全部已验证）"}`,
      `- 三环外未展开子系统: RDB/AOF 持久化写扩散 (\`rdb.c\`/\`aof.c\`)、主从复制与 Cluster 槽路由 (\`cluster.c\`)`,
      `- 已隔离的个人未验证假设数: ${state.notes.filter(x => x.hypothesis).length} 条（保留于个人日志，禁止 Coding Agent 当作已确认事实）`
    );
    return lines.join("\n");
  }

  if (tabIdx === 1) {
    // Live MCP Server Tool Simulator output
    const toolPayloads = [
      {
        tool: "get_verified_flow",
        args: { entrypoint: "SET", snapshot: "7.2.4" },
        response: {
          snapshot: REDIS_SNAPSHOT,
          verified_chain: PART_IDS.map(n => ({
            step: n,
            mechanism: QUEST_COURSE[n].title,
            human_alias: state.aliases["n" + n] || QUEST_COURSE[n].defaultAlias,
            anchor: `${SOURCES[QUEST_COURSE[n].src].file}:${SOURCES[QUEST_COURSE[n].src].start}`,
            verification_status: state.verified.includes(n) ? "verified_independent" : state.done.includes(n) ? "completed_unverified" : "unexplored"
          })),
          triplet_causal_seal: state.tripletLocked
        }
      },
      {
        tool: "get_symbol_human_context",
        args: { symbol: "processCommand" },
        response: {
          symbol: "processCommand",
          symbolHash: SOURCES.process.hash,
          file: "src/server.c:3865-3874",
          human_alias: state.aliases.n5 || QUEST_COURSE[5].defaultAlias,
          verified_invariants: [
            "拒绝非法请求后返回 C_OK 代表 client 连接存活，仅在连接已销毁时返回 C_ERR",
            "commandCheckArity 必须先于 ACLCheckAllPerm 执行以免越界提取 key"
          ],
          unexplored_dark_currents: SOURCES.process.darkCurrents,
          quarantined_personal_hypotheses_excluded: state.notes.filter(x => x.hypothesis).length
        }
      },
      {
        tool: "mcp_config_export (.cursor/mcp.json & Antigravity)",
        args: {},
        response: {
          mcpServers: {
            "codequest-memory": {
              command: "npx",
              args: ["-y", "@codequest/mcp-server", "--workspace", ".codequest/memory.json"],
              env: { CODEQUEST_STRICT_FACT_GATE: "true" }
            }
          }
        }
      }
    ];
    return JSON.stringify(toolPayloads[state.mcpToolIdx || 0], null, 2);
  }

  if (tabIdx === 2) {
    // Readable Study Pack (.md)
    return [
      `# Redis 7.2.4 个人源码理解包 (Readable Study Pack)`,
      `- 导出时间：2026-12-30 | 源码版本：Redis ${REDIS_SNAPSHOT.tag}`,
      `- 课程完成：${state.done.length}/7 | 独立迁移验证：${state.verified.length}/7 | 三联因果印刻：${state.tripletLocked ? "已锁死" : "待完成"}`,
      ``,
      `## 我的双层语义地标`,
      ...PART_IDS.map(n => `- **Part 0${n} ${partTitle(n)}** (${state.aliases["n" + n] || QUEST_COURSE[n].defaultAlias}) — [${state.verified.includes(n) ? "已验证" : state.done.includes(n) ? "已完成" : "待探索"}]`),
      ``,
      `## 个人发现与思考笔记`,
      ...(state.notes.map(n => `- [个人笔记 · Part 0${n.part}] ${n.text}`)),
      ...(state.logs.slice(0, 6).map(l => `- [${l.kind} · ${l.title}] ${l.text}`))
    ].join("\n");
  }

  // Tab 3: Full Recovery Checkpoint Package (.json)
  return JSON.stringify({
    protocol_version: "1.1-fusion",
    snapshot: REDIS_SNAPSHOT,
    checkpoint: {
      current_part: state.current,
      done: state.done,
      verified_independent: state.verified,
      triplet_locked: state.tripletLocked,
      aliases: state.aliases,
      pinned_coords: state.pinnedCoords,
      transitive_bridges: state.summaries,
      personal_notes: state.notes
    }
  }, null, 2);
}

function renderCompilerPage() {
  const tab = state.compilerTab || 0;
  const tabNames = [
    ["AGENTS.md 架构约束预览", "file"],
    ["本地 MCP Server 实时演练", "cpu"],
    ["可读理解包 (.md)", "journal"],
    ["完整检查点恢复包 (.json)", "layers"]
  ];
  const outputText = compileArtifactContent(tab);

  return `
    <div class="page-title">
      <div>
        <div class="eyebrow">${icon("cpu", 16)} 人类学习 → AI 编码记忆复利闭环 (CodeWilds MCP × CodeQuest V1.1 证据闸门)</div>
        <h1>高可信 AI 记忆与四大成果编译器</h1>
        <p class="lede">将你亲手验证的源码机制、业务别名与跨层桥接编译为 <code>AGENTS.md</code> 与本地 MCP 工具，同时严格拦截未证实的个人猜测，杜绝污染 Coding Agent。</p>
      </div>
    </div>

    <div class="compiler-grid">
      <aside class="panel" style="padding:20px">
        <div class="eyebrow">${icon("verified", 16)} V1.1 确定性事实审计闸门</div>
        <p style="font-size:0.83rem;color:var(--dim);margin-top:6px">仅放行同时具备「真实源码快照锚点 + 独立迁移验证」的结论进入 Agent 工程规则：</p>

        <div class="audit-gate-list">
          <div class="audit-item" style="border-color:var(--mint-border);background:var(--mint-surface)">
            <strong style="color:var(--mint)">✓ 已放行工程事实 (${state.verified.length} 项机制 + ${state.summaries.length} 条桥接)</strong>
            <p style="color:var(--text-soft);margin-top:4px">绑定 <code>redis/redis@7.2.4</code> 行级证据与符号指纹，包含 ${Object.keys(state.aliases).length} 个用户业务别名。</p>
          </div>

          <div class="audit-item" style="border-color:var(--amber-border);background:var(--amber-surface)">
            <strong style="color:var(--amber)">⊘ 已隔离个人未验证假设 (${state.notes.length} 条笔记)</strong>
            <p style="color:var(--text-soft);margin-top:4px">例如关于 <code>MULTI</code> 入队报错时机的个人猜想：仅保存在「可读理解包」与「恢复包」中，<strong>绝不写入 <code>AGENTS.md</code></strong>。</p>
          </div>

          <div class="audit-item">
            <strong style="color:var(--sky)">◌ 显式携带未覆盖边界</strong>
            <p style="color:var(--dim);margin-top:4px">自动向 Coding Agent 声明 RDB/AOF 与 Cluster 属于当前三环外未验证区，防止 AI 盲目外推。</p>
          </div>
        </div>
      </aside>

      <section class="panel" style="padding:22px 24px">
        <div class="tabbar" style="margin-bottom:14px">
          ${tabNames.map(([label, ic], i) => `
            <button class="${tab === i ? "selected" : ""}" data-act="compilerTab:${i}">${icon(ic, 15)} ${esc(label)}</button>
          `).join("")}
        </div>

        ${tab === 1 ? `
          <div class="actions" style="margin-bottom:12px">
            <span class="smallcap">点击模拟 Antigravity / Cursor 调用本地 MCP 只读工具：</span>
            ${["get_verified_flow(\"SET\")", "get_symbol_human_context(\"processCommand\")", "导出 .cursor/mcp.json"].map((t, i) => `
              <button class="soft ${(state.mcpToolIdx || 0) === i ? "active-toggle" : ""}" style="${(state.mcpToolIdx || 0) === i ? "border-color:var(--mint);color:var(--mint)" : ""}" data-act="mcpTool:${i}"><code>${esc(t)}</code></button>
            `).join("")}
          </div>
        ` : ""}

        <div class="snippet" style="margin:0">
          <div class="snippet-head">
            <code>${["ARCHITECTURE_MEMORY.md (追加引用至 AGENTS.md)", "mcp://codequest-memory/response.json", "CodeQuest-Redis-StudyPack.md", "codequest-checkpoint-7.2.4.json"][tab]}</code>
            <div class="actions" style="gap:8px">
              <button class="soft" style="min-height:28px;padding:3px 10px" data-act="copyCompiled">${icon("copy", 14)} 复制内容</button>
              <button class="soft" style="min-height:28px;padding:3px 10px" data-act="downloadCompiled">${icon("download", 14)} 下载文件</button>
            </div>
          </div>
          <div class="source-body" style="max-height:430px;overflow-y:auto">
            <pre style="padding:14px 18px;white-space:pre-wrap;width:100%"><code>${esc(outputText)}</code></pre>
          </div>
        </div>
      </section>
    </div>
  `;
}

/* ==================== MATUSCHAK MULTI-PANE SLIDING CALL-STACK DRAWER ==================== */
function openMatuschakSource(id, append = false) {
  if (!SOURCES[id]) return;
  if (!append || !Array.isArray(state.sourceStack) || !state.sourceStack.length) {
    state.sourceStack = [id];
  } else {
    const existingIdx = state.sourceStack.indexOf(id);
    if (existingIdx >= 0) {
      state.sourceStack = state.sourceStack.slice(0, existingIdx + 1);
    } else {
      state.sourceStack.push(id);
    }
  }

  const s = SOURCES[id];
  addLog("源码足迹", `踏勘了 ${s.symbol}`, `${s.file} · L${s.start}–${s.end} (${s.hash})`, s.part, id);

  const stack = state.sourceStack;
  const spineIds = stack.length > 2 ? stack.slice(0, -2) : [];
  const visibleIds = stack.length >= 2 ? stack.slice(-2) : stack;

  const drawerHtml = `
    <header class="modal-head">
      <div>
        <h2 id="modalTitle">${icon("code", 20)} Matuschak 滑动源码证据栈 <span class="badge mono">栈深 ${stack.length} 层 · 零污染主地图</span></h2>
      </div>
      <div class="actions">
        ${stack.length >= 2 ? `<button class="primary" style="min-height:34px;padding:5px 13px;font-size:0.84rem" data-act="openBridgeModal">${icon("pin", 15)} 拓印跨层桥接到地图 (${stack.length} 跳)</button>` : ""}
        <button class="iconbtn" data-act="closeModal" aria-label="关闭抽屉">${icon("close", 19)}</button>
      </div>
    </header>

    <div class="matuschak-stack">
      ${spineIds.length ? `
        <div class="matuschak-spines" aria-label="已折叠的上游调用脊柱">
          ${spineIds.map((sid, idx) => `
            <button class="spine-tab" data-act="spineJump:${idx}" title="点击回溯至 ${esc(SOURCES[sid].symbol)}">
              <span>0${idx + 1} · ${esc(SOURCES[sid].symbol)}</span>
            </button>
          `).join("")}
        </div>
      ` : ""}

      <div class="matuschak-panes">
        ${visibleIds.map((vid, idx) => renderSingleMatuschakPane(vid, visibleIds.length === 2 && idx === 0, stack.indexOf(vid))).join("")}
      </div>
    </div>
  `;

  const modal = $("#overlay");
  modal.className = "matuschak-drawer";
  modal.innerHTML = drawerHtml;
  openDialogSafely(modal);
  saveState();
}

function renderSingleMatuschakPane(id, isCallerPane, stackIdx) {
  const s = SOURCES[id];
  const partDone = state.done.includes(s.part);
  const partVerified = state.verified.includes(s.part);
  const shieldKey = "drawer_" + id;
  const isShielded = state.spoilerShield && !state.unblurred[shieldKey];
  const ghUrl = `https://github.com/redis/redis/blob/7.2.4/${s.file}#L${s.start}-L${s.end}`;

  return `
    <div class="source-pane ${isCallerPane ? "caller-pane" : ""}">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
        <span class="badge ${isCallerPane ? "" : "mint"} mono">${isCallerPane ? `上游调用帧 #0${stackIdx + 1}` : `当前焦点帧 #0${stackIdx + 1}`}</span>
        <a href="${ghUrl}" target="_blank" rel="noreferrer" style="font-size:0.8rem">GitHub 7.2.4 原文 ↗</a>
      </div>

      <h3 style="font-size:1.15rem;margin-bottom:6px"><code>${esc(s.symbol)}</code></h3>
      <p style="font-size:0.9rem;color:var(--text-soft);line-height:1.68">${tagCodeTerms(s.desc)}</p>

      ${s.structs?.length ? `
        <div class="actions" style="gap:6px;margin-top:10px">
          ${s.structs.map(st => `<span class="badge sky mono" style="font-size:0.72rem">${esc(st)}</span>`).join("")}
        </div>
      ` : ""}

      ${renderCodeSnippet(id, false)}

      <div class="spoiler-box ${isShielded ? "shielded" : ""}" style="padding:12px 14px;margin:12px 0">
        <div class="spoiler-content">
          <strong style="font-size:0.81rem;color:var(--mint)">深层边界与防坑注解：</strong>
          <p style="font-size:0.84rem;color:var(--text-soft);margin-top:4px;line-height:1.62">${tagCodeTerms(s.deepNote)}</p>
        </div>
        ${isShielded ? `
          <div class="spoiler-mask" style="padding:8px">
            <button class="soft" style="font-size:0.79rem;min-height:28px" data-act="unblurDrawer:${id}">${icon("eye", 14)} 掀开深层源码批注</button>
          </div>
        ` : ""}
      </div>

      ${s.calls?.length ? `
        <div style="margin-top:14px">
          <div class="smallcap" style="margin-bottom:6px">顺着高信息气味连线继续向右滑出新卡（不污染主地图）：</div>
          ${s.calls.map(c => {
            const target = SOURCES[c.to];
            if (!target) return "";
            return `
              <button class="scent-call-row" data-act="followSource:${c.to}">
                <div style="min-width:0">
                  <code style="font-weight:650;color:var(--sky);font-size:0.86rem">${esc(target.symbol)}</code>
                  <span style="display:block;font-size:0.76rem;color:var(--amber);margin-top:2px">${esc(c.scent)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex:none">
                  <span class="badge mono" style="font-size:0.68rem">${c.confidence === "heuristic" ? "函数指针动态派发" : "LSP 精确调用"}</span>
                  ${icon("right", 15)}
                </div>
              </button>
            `;
          }).join("")}
        </div>
      ` : ""}

      <div style="margin-top:16px;padding:12px 14px;border-radius:10px;background:var(--panel-2);border:1px solid var(--line)">
        <div class="smallcap">源码反向认知导航 (Reverse Cognitive Radar)</div>
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:6px">
          <span style="font-size:0.85rem">所属机制：<b>Part ${pad2(s.part)} · ${esc(partTitle(s.part))}</b></span>
          <span class="badge ${partVerified ? "mint" : partDone ? "sky" : "amber"}">${partVerified ? "已独立验证" : partDone ? "已学待验证" : "尚未探索"}</span>
        </div>
        <div class="actions" style="margin-top:10px">
          <button class="soft" data-act="lesson:${s.part}">${icon("compass", 14)} 跳至该节学习台</button>
          ${stackIdx > 0 ? `<button class="link" data-act="spineJump:${stackIdx}">${icon("left", 14)} 仅聚焦此帧</button>` : ""}
        </div>
      </div>
    </div>
  `;
}

/* ==================== DIALOGS: RUMOR DETECTIVE, TUTOR, PROFILE, SEARCH, SETTINGS ==================== */
function openDialogSafely(modal) {
  if (!modal.open) {
    try {
      modal.showModal();
    } catch {
      modal.setAttribute("open", "");
    }
  }
  document.body.classList.add("locked");
}

function showStandardModal(titleHtml, bodyHtml) {
  const modal = $("#overlay");
  modal.className = "";
  modal.innerHTML = `
    <header class="modal-head">
      <h2 id="modalTitle">${titleHtml}</h2>
      <button class="iconbtn" data-act="closeModal" aria-label="关闭弹窗">${icon("close", 18)}</button>
    </header>
    <div class="modal-content">${bodyHtml}</div>
  `;
  openDialogSafely(modal);
}

function closeModal() {
  const modal = $("#overlay");
  if (modal && modal.open) {
    try { modal.close(); } catch { modal.removeAttribute("open"); }
  }
  document.body.classList.remove("locked");
}

function openRumorBranchModal(branchId) {
  const b = RUMOR_BRANCHES[branchId];
  if (!b) return;
  addUnique(state.exploredRumors, "r_" + branchId);
  showStandardModal(
    `${icon("branch", 19)} 支线侦探案卷 · ${esc(b.code)}`,
    `
      <div class="badge amber" style="margin-bottom:10px">主线现场已完整保留 · 随时一键原位返回</div>
      <h3 style="font-size:1.22rem;margin-bottom:8px">${esc(b.title)}</h3>
      <p class="lede" style="font-size:0.93rem;margin-bottom:14px">${esc(b.summary)}</p>
      ${renderCodeSnippet(b.src, false)}
      <div class="row-foot">
        <button class="secondary" data-act="closeModal">返回原主线位置</button>
        <div class="actions">
          ${branchId === "rehash" ? `<button class="soft" data-act="jumpRehashLab">${icon("lab", 15)} 去双表显微镜亲手步进</button>` : ""}
          <button class="primary" data-act="keepRumorLog:${branchId}">${icon("bookmark", 15)} 归档线索至发现日志</button>
        </div>
      </div>
    `
  );
  saveState();
}

function openBridgeImprintModal() {
  const ids = [...(state.sourceStack || [])];
  if (ids.length < 2) return;
  const draft = `${ids.map(k => SOURCES[k].symbol).join(" → ")}：${SOURCES[ids[0]].symbol} 经中间层最终由 ${SOURCES[ids[ids.length - 1]].symbol} 完成核心职责。`;
  showStandardModal(
    `${icon("pin", 19)} 拓印跨层桥接到认知地图`,
    `
      <p class="lede" style="font-size:0.91rem;margin-bottom:12px">只把这段探索提炼出的机制因果留到长期认知地图，中间 ${ids.length} 层调用自动折叠为可展开桥接虚线：</p>
      <div class="resp-stream">${ids.map(k => `<span class="resp-tok active">${esc(SOURCES[k].symbol)}</span>`).join(`<span>›</span>`)}</div>
      <label for="bridgeSummaryInput" style="font-size:0.84rem;color:var(--dim);display:block;margin:10px 0 6px">跨层机制摘要（可按你的业务语言微调）：</label>
      <textarea id="bridgeSummaryInput" rows="4" maxlength="1000">${esc(draft)}</textarea>
      <div class="row-foot">
        <button class="link" data-act="backToDrawer">返回源码抽屉</button>
        <button class="primary" data-act="confirmBridgeImprint">${icon("map", 16)} 拓印上墙</button>
      </div>
    `
  );
}

function openTutorModal(modeIdx = 0) {
  const n = Math.min(state.current, 7);
  const l = QUEST_COURSE[n];
  const modes = ["引导思考", "直白解释", "反事实挑战"];
  const texts = [
    l.hint,
    l.why,
    `反事实追问：如果把 ${SOURCES[l.src].symbol} 这一步直接删掉或挪到最后，哪一类异常输入会直接击穿系统边界？`
  ];
  showStandardModal(
    `${icon("spark", 19)} 苏格拉底导师 · Part ${pad2(n)}`,
    `
      <div class="segments" style="margin-bottom:16px">
        ${modes.map((m, i) => `<button class="${i === modeIdx ? "selected" : ""}" data-act="tutor:${i}">${m}</button>`).join("")}
      </div>
      <h3 style="margin-bottom:8px">${tagCodeTerms(modeIdx === 2 ? l.challenge : l.question)}</h3>
      <p class="lede" style="font-size:0.94rem">${tagCodeTerms(texts[modeIdx])}</p>
      <div class="row-foot">
        <button class="soft" data-act="open:${l.src}">${icon("code", 15)} 查看关联 C 源码</button>
        <button class="primary" data-act="setStage:${["activity", "explain", "challenge"][modeIdx]}">${["去动手实验", "看源码解读", "去做迁移验证"][modeIdx]}</button>
      </div>
    `
  );
}

function openProfileModal() {
  showStandardModal(
    `${icon("verified", 20)} 六维正交认知档案`,
    `
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">
        <div class="audit-item"><small style="color:var(--dim)">三环证据准备率</small><strong style="display:block;font-size:1.15rem;color:var(--sky)">100% (7/7)</strong></div>
        <div class="audit-item"><small style="color:var(--dim)">课程探索完成度</small><strong style="display:block;font-size:1.15rem;color:var(--text)">${state.done.length} / 7 节</strong></div>
        <div class="audit-item"><small style="color:var(--dim)">无辅助独立验证</small><strong style="display:block;font-size:1.15rem;color:var(--mint)">${state.verified.length} / 7 项</strong></div>
      </div>
      <p style="font-size:0.81rem;color:var(--dim);margin-bottom:12px">防虚假掌握契约：阅读源码、拖拽锁定节点或猜对课前预测均不升级掌握状态；仅首次无提示答对新情境迁移题点亮绿色护盾。</p>
      <div style="display:grid;gap:6px">
        ${PART_IDS.map(n => {
          const ver = state.verified.includes(n);
          const done = state.done.includes(n);
          return `
            <button class="scent-call-row" style="margin:0" data-act="verifyJump:${n}">
              <span style="display:flex;align-items:center;gap:8px;text-align:left">
                <span style="color:${ver ? "var(--mint)" : "var(--dim)"}">${icon(ver ? "verified" : "target", 16)}</span>
                <span style="font-size:0.88rem">${esc(QUEST_COURSE[n].goal)}</span>
              </span>
              <span class="badge ${ver ? "mint" : done ? "sky" : ""}">${ver ? "已独立验证" : done ? "已完成 · 待验证" : "待探索"}</span>
            </button>
          `;
        }).join("")}
      </div>
      <div class="row-foot">
        <button class="soft" data-act="lesson:8">${icon("flag", 15)} 三联因果锁死：${state.tripletLocked ? "已印刻 ✓" : "前往挑战"}</button>
        <button class="primary" data-act="page:compiler">${icon("cpu", 15)} 编译 AI 记忆</button>
      </div>
    `
  );
}

function openProjectModal() {
  showStandardModal(
    `${REDIS_LOGO_SVG} <span>仓库快照与三环准备清单</span>`,
    `
      <div class="audit-item" style="margin-bottom:12px">
        <div style="display:flex;justify-content:space-between"><strong>redis / redis</strong><code style="color:var(--mint)">tag: 7.2.4 (${REDIS_SNAPSHOT.commit})</code></div>
        <p style="font-size:0.82rem;color:var(--dim);margin-top:6px">${esc(REDIS_SNAPSHOT.ringCoverage)}。所有标准评分、实验模型与下一步推荐均已本地版本化就绪。</p>
      </div>
      <div class="smallcap" style="margin:12px 0 6px">一键切换体验档案预设（快速体验不同探索阶段）：</div>
      <div style="display:grid;gap:8px">
        <button class="scent-call-row" style="margin:0" data-act="applyPreset:demo"><span><b>经典第 5 节演示态（默认推荐）</b><small style="display:block;color:var(--dim)">前 4 节已探索、含示例别名与待隔离个人猜想笔记</small></span>${icon("right", 15)}</button>
        <button class="scent-call-row" style="margin:0" data-act="applyPreset:empty"><span><b>第 1 节空白开荒态</b><small style="display:block;color:var(--dim)">零进度从头体验战争迷雾逐步散开的心流</small></span>${icon("right", 15)}</button>
        <button class="scent-call-row" style="margin:0" data-act="applyPreset:master"><span><b>全满贯石刻大师态</b><small style="display:block;color:var(--dim)">7 节全验证 + 三联因果锁死 + 完整 AGENTS.md 导出预览</small></span>${icon("right", 15)}</button>
      </div>
    `
  );
}

function openSettingsModal() {
  showStandardModal(
    `${icon("settings", 19)} 学习偏好与环境设置`,
    `
      <div style="display:grid;gap:16px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>界面主题风格</span>
          <div class="segments">
            <button class="${state.theme !== "light" ? "selected" : ""}" data-act="setTheme:dark">深色制图室</button>
            <button class="${state.theme === "light" ? "selected" : ""}" data-act="setTheme:light">浅色羊皮蓝图</button>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>反剧透磨砂玻璃遮罩</span>
          <div class="segments">
            <button class="${state.spoilerShield ? "selected" : ""}" data-act="setSpoiler:1">开启遮罩</button>
            <button class="${!state.spoilerShield ? "selected" : ""}" data-act="setSpoiler:0">全局速览模式</button>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>阅读字号比例</span>
          <div class="segments">
            ${[100, 108, 116].map(sz => `<button class="${state.fontSize === sz ? "selected" : ""}" data-act="setFontSize:${sz}">${sz}%</button>`).join("")}
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>减少界面过渡动效</span>
          <div class="segments">
            <button class="${!state.still ? "selected" : ""}" data-act="setMotion:0">标准</button>
            <button class="${state.still ? "selected" : ""}" data-act="setMotion:1">精简无动画</button>
          </div>
        </div>
      </div>
      <div class="row-foot">
        <button class="soft" data-act="projectMenu">切换进度起点预设…</button>
        <button class="primary" data-act="closeModal">完成</button>
      </div>
    `
  );
}

function openSearchModal() {
  showStandardModal(
    `${icon("search", 19)} 全局检索 (课程 · Redis 7.2.4 符号 · 传闻)`,
    `
      <input id="omniQuery" type="search" placeholder="输入函数名 (如 processCommand, dictRehash)、文件名或问题关键词…" autofocus />
      <div id="omniResults" style="margin-top:12px;display:grid;gap:6px"></div>
    `
  );
  updateSearchMatches("");
  setTimeout(() => $("#omniQuery")?.focus(), 20);
}

function updateSearchMatches(q) {
  const box = $("#omniResults");
  if (!box) return;
  const kw = q.trim().toLowerCase();
  const items = [
    ...PART_IDS.map(n => ({ title: `Part ${pad2(n)} · ${partTitle(n)}`, sub: QUEST_COURSE[n].question, act: `lesson:${n}`, ic: "compass" })),
    ...Object.entries(SOURCES).map(([id, s]) => ({ title: s.symbol, sub: `${s.file}:L${s.start}-${s.end} · ${s.desc.slice(0, 38)}…`, act: `open:${id}`, ic: "code" })),
    ...Object.values(RUMOR_BRANCHES).map(b => ({ title: `${b.code} · ${b.title}`, sub: b.rumorQuestion, act: `branch:${b.id}`, ic: "branch" }))
  ].filter(it => (it.title + " " + it.sub).toLowerCase().includes(kw)).slice(0, 12);

  box.innerHTML = items.length ? items.map(it => `
    <button class="scent-call-row" style="margin:0" data-act="${it.act}">
      <div style="display:flex;align-items:center;gap:10px;min-width:0">
        <span style="color:var(--mint)">${icon(it.ic, 16)}</span>
        <div style="min-width:0">
          <strong style="display:block;font-size:0.89rem">${esc(it.title)}</strong>
          <small style="color:var(--dim);font-size:0.78rem;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.sub)}</small>
        </div>
      </div>
      ${icon("right", 14)}
    </button>
  `).join("") : `<p style="color:var(--dim);text-align:center;padding:22px 0">未找到匹配项，试试 <code>arity</code>、<code>server.c</code> 或 <code>rehash</code>。</p>`;
}

function openNoteModal(editIdx) {
  const existing = editIdx !== undefined ? state.notes[editIdx] : null;
  showStandardModal(
    `${icon("note", 19)} ${existing ? "编辑探索笔记" : "记录探索发现或待验证假设"}`,
    `
      <label for="notePartSelect" style="font-size:0.84rem;color:var(--dim);display:block;margin-bottom:6px">关联机制章节</label>
      <select id="notePartSelect" style="margin-bottom:12px">
        ${PART_IDS.map(n => `<option value="${n}" ${n === (existing?.part || Math.min(state.current, 7)) ? "selected" : ""}>Part ${pad2(n)} · ${esc(partTitle(n))}</option>`).join("")}
      </select>
      <label for="noteBodyInput" style="font-size:0.84rem;color:var(--dim);display:block;margin-bottom:6px">你的理解、疑问或业务推演</label>
      <textarea id="noteBodyInput" rows="5" maxlength="2000" placeholder="写下你的推演猜想或待查证线索…">${esc(existing?.text || "")}</textarea>
      <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:0.84rem;color:var(--amber);cursor:pointer">
        <input id="noteHypoCheck" type="checkbox" ${existing ? (existing.hypothesis ? "checked" : "") : "checked"} style="width:auto" />
        标记为「个人待验证假设」（编译 AGENTS.md 时自动隔离，防止误导 AI 编码代理）
      </label>
      <div class="row-foot">
        <button class="link" data-act="closeModal">取消</button>
        <button class="primary" data-act="saveNote:${editIdx ?? ""}">${icon("check", 16)} 保存笔记</button>
      </div>
    `
  );
}

/* ==================== MAIN RENDER & ACTION DISPATCHER ==================== */
let pulseTimer = null;
function stopPulseTimer() {
  if (pulseTimer) {
    clearInterval(pulseTimer);
    pulseTimer = null;
  }
  state.pulseLab.playing = false;
}

function draw(preserveScroll = false) {
  const prevY = preserveScroll ? window.scrollY : 0;
  document.documentElement.classList.toggle("theme-light", state.theme === "light");
  document.documentElement.classList.toggle("still", !!state.still);
  document.documentElement.style.fontSize = (state.fontSize || 100) + "%";

  renderHeader();
  const views = {
    hub: renderHubPage,
    learn: renderLearningPage,
    map: renderAtlasPage,
    lab: renderLabPage,
    log: renderJournalPage,
    compiler: renderCompilerPage
  };
  $("#content").innerHTML = (views[state.page] || renderLearningPage)();

  if (state.page === "map") {
    bindAtlasPointerEvents();
  }
  saveState();
  if (preserveScroll) window.scrollTo(0, prevY);
  else window.scrollTo(0, 0);
}

function handleAction(rawAct) {
  const idxColon = rawAct.indexOf(":");
  const act = idxColon >= 0 ? rawAct.slice(0, idxColon) : rawAct;
  const arg = idxColon >= 0 ? rawAct.slice(idxColon + 1) : "";
  const n = state.current;
  const ans = (state.answers[n] = state.answers[n] || {});
  const lesson = QUEST_COURSE[n];

  switch (act) {
    case "hub":
      stopPulseTimer(); closeModal(); state.page = "hub"; draw(); break;
    case "page":
      stopPulseTimer(); closeModal(); state.page = arg; draw(); break;
    case "projectMenu":
      openProjectModal(); break;
    case "applyPreset":
      stopPulseTimer(); closeModal(); state = createPresetState(arg); draw();
      notify(arg === "empty" ? "已切换至第 1 节空白开荒模式" : arg === "master" ? "已解锁全满贯石刻大师态" : "已恢复第 5 节经典演示进度");
      break;
    case "search":
      openSearchModal(); break;
    case "settings":
      openSettingsModal(); break;
    case "profile":
      openProfileModal(); break;
    case "closeModal":
      closeModal(); break;
    case "toggleTheme":
      state.theme = state.theme === "light" ? "dark" : "light"; draw(true);
      notify(state.theme === "light" ? "已切换至浅色羊皮图纸蓝图主题" : "已切换至深色制图室主题");
      break;
    case "setTheme":
      state.theme = arg; draw(true); openSettingsModal(); break;
    case "toggleSpoiler":
      state.spoilerShield = !state.spoilerShield; draw(true);
      notify(state.spoilerShield ? "已开启反剧透磨砂玻璃保护" : "已切换至全局速览模式（所有深层批注直接展开）");
      break;
    case "setSpoiler":
      state.spoilerShield = arg === "1"; draw(true); openSettingsModal(); break;
    case "setFontSize":
      state.fontSize = +arg; draw(true); openSettingsModal(); break;
    case "setMotion":
      state.still = arg === "1"; draw(true); openSettingsModal(); break;

    /* Learning Spine & Stages */
    case "collapseSpine":
      state.compact = !state.compact; draw(true); break;
    case "mobilePathsModal":
      showStandardModal(`${icon("route", 18)} 探索路径`, renderPathSpine()); break;
    case "lesson":
      closeModal(); state.page = "learn"; state.current = +arg; draw(); break;
    case "verifyJump":
      closeModal(); state.page = "learn"; state.current = +arg; state.steps[+arg] = "challenge"; draw(); break;
    case "setStage":
      closeModal(); state.page = "learn"; state.steps[n] = arg; draw(); break;
    case "pickPredict":
      ans.predict = +arg; draw(true); break;
    case "toggleHint":
      ans.hint = !ans.hint; draw(true); break;
    case "predictUnknown":
      ans.predict = -1; ans.hint = false; state.steps[n] = "activity"; draw(); break;
    case "unblur":
      state.unblurred[arg] = true; draw(true); break;
    case "pickChallenge":
      if (!ans.checked) { ans.challenge = +arg; draw(true); } break;
    case "challengeClue":
      ans.clue = !ans.clue; ans.helped = true; draw(true); break;
    case "revealAnswer":
      ans.checked = true; ans.revealed = true; ans.helped = true; delete ans.challenge; draw(true); break;
    case "submitChallenge": {
      if (!Number.isInteger(ans.challenge)) break;
      ans.checked = true;
      ans.revealed = false;
      const ok = ans.challenge === lesson.answer;
      if (ok) {
        addUnique(state.done, n);
        if (!ans.helped && !ans.attempts) {
          addUnique(state.verified, n);
          notify(`🛡️ 独立验证通过！Part ${pad2(n)} 已石刻印刻至认知地图`);
        }
        addLog("发现", `攻克了「${lesson.title}」迁移验证`, lesson.reason, n, lesson.more);
      } else {
        addLog("误解修正", `重新辨析「${lesson.title}」职责边界`, lesson.reason, n, lesson.src);
      }
      ans.attempts = (ans.attempts || 0) + 1;
      draw(true);
      break;
    }
    case "retryChallenge":
      delete ans.challenge; ans.checked = false; ans.revealed = false; ans.clue = false; draw(true); break;
    case "nextLesson":
      state.current = Math.min(8, n + 1); draw(); break;
    case "toggleMark":
      if (state.marks.includes(n)) {
        state.marks = state.marks.filter(x => x !== n); notify("已取消本节收藏");
      } else {
        state.marks.unshift(n); notify("已收藏至发现日志");
      }
      draw(true); break;
    case "tutor":
      openTutorModal(+arg || 0); break;

    /* Lesson Inline Mini-Experiments */
    case "lessonExp": {
      const [pStr, sStr] = arg.split(":");
      state.lessonExp[+pStr] = +sStr;
      draw(true);
      break;
    }
    case "toggleNxExists":
      state.nxKeyExists = !(state.nxKeyExists ?? true); draw(true); break;
    case "toggleNxKeepTtl":
      state.nxKeepTtl = !state.nxKeepTtl; draw(true); break;

    /* Matuschak Sliding Drawer & Transitive Bridge Imprinting */
    case "open":
      openMatuschakSource(arg, false); break;
    case "followSource":
      openMatuschakSource(arg, true); break;
    case "spineJump":
      state.sourceStack = state.sourceStack.slice(0, +arg + 1);
      openMatuschakSource(state.sourceStack[state.sourceStack.length - 1], true);
      break;
    case "unblurDrawer":
      state.unblurred["drawer_" + arg] = true;
      openMatuschakSource(state.sourceStack[state.sourceStack.length - 1], true);
      break;
    case "openBridgeModal":
      openBridgeImprintModal(); break;
    case "backToDrawer":
      openMatuschakSource(state.sourceStack[state.sourceStack.length - 1], true); break;
    case "confirmBridgeImprint": {
      const txt = $("#bridgeSummaryInput")?.value.trim();
      if (!txt) { notify("请填写简短摘要"); break; }
      state.summaries.unshift({ ids: [...state.sourceStack], text: txt });
      closeModal();
      state.page = "map";
      state.atlasZoomLevel = "Z1";
      draw();
      notify("📌 跨层桥接边已拓印到认知地图！");
      break;
    }
    case "undoBridge":
      state.summaries.shift(); draw(true); notify("已撤销最近一条跨层桥接"); break;
    case "inspectBridge": {
      const br = state.summaries[+arg];
      if (br) {
        state.sourceStack = [...br.ids];
        openMatuschakSource(br.ids[br.ids.length - 1], true);
      }
      break;
    }

    /* Rumor Branches */
    case "branch":
      openRumorBranchModal(arg); break;
    case "keepRumorLog": {
      const rb = RUMOR_BRANCHES[arg];
      addLog("发现", `${rb.code} · ${rb.title}`, rb.summary, rb.parentPart, rb.src);
      closeModal();
      notify("支线线索已归档至发现日志");
      draw(true);
      break;
    }
    case "jumpRehashLab":
      closeModal(); state.page = "lab"; state.labTab = 2; draw(); break;

    /* Cognitive Atlas Actions */
    case "atlasZ":
      state.atlasZoomLevel = arg; draw(true); break;
    case "atlasScale":
      state.atlasScale = Math.max(0.75, Math.min(1.35, Math.round(((state.atlasScale || 1) + parseFloat(arg)) * 100) / 100));
      draw(true); break;
    case "atlasResetLayout":
      state.atlasScale = 1; state.atlasPan = { x: 0, y: 0 }; state.pinnedCoords = {};
      draw(true); notify("画布缩放与节点坐标已复位"); break;
    case "atlasTime":
      state.atlasTime = +arg; draw(true); break;
    case "atlasNode":
      if (state.suppressNextClick) { state.suppressNextClick = false; break; }
      state.selectedAtlasNode = arg; draw(true); break;
    case "selectZ0":
      state.selectedZ0 = arg; draw(true); break;
    case "saveAlias": {
      const val = $("#aliasInput")?.value.trim();
      if (val) {
        state.aliases[arg] = val;
        notify(`📌 已印刻双层业务别名：「${val}」`);
      } else {
        delete state.aliases[arg];
        notify("已恢复默认机制名称");
      }
      draw(true);
      break;
    }
    case "clearDark":
      addUnique(state.exploredDarkParts, +arg);
      notify("已标记该节点的暗流分支为已踏勘");
      draw(true); break;

    /* Mechanism Labs */
    case "labTab":
      stopPulseTimer(); state.labTab = +arg; draw(true); break;
    case "pulseJump": {
      const stepMap = { 1: 0, 2: 1, 3: 0, 4: 2, 5: 2, 6: 4, 7: 5 };
      state.page = "lab"; state.labTab = 0; state.pulseLab.step = stepMap[+arg] ?? 2;
      draw(); break;
    }
    case "pulsePreset":
      stopPulseTimer();
      state.pulseLab.cmdInput = decodeURIComponent(arg);
      state.pulseLab.step = 0;
      draw(true); break;
    case "pulseStep":
      stopPulseTimer();
      state.pulseLab.step = +arg;
      draw(true); break;
    case "pulseFlag":
      state.pulseLab.flags[arg] = !state.pulseLab.flags[arg];
      draw(true); break;
    case "pulseResetDb":
      state.pulseLab.db = { "user:42": { val: "Bob", ttl: "120s" }, "site:mode": { val: "production", ttl: null } };
      notify("模拟数据库 db[0] 已恢复初始键值");
      draw(true); break;
    case "pulseCommit": {
      const sim = evaluateRedisPipeline(state.pulseLab.cmdInput, state.pulseLab.db, state.pulseLab.flags);
      if (sim.interceptAt === -1) {
        state.pulseLab.db = sim.nextDb;
        state.pulseLab.step = 5;
        notify(`✓ 已提交变更至模拟 db[0]：${sim.dbMutation}`);
      } else {
        state.pulseLab.step = sim.interceptAt;
        notify("该命令被前置拦截，db[0] 未发生变更");
      }
      draw(true);
      break;
    }
    case "pulseAuto": {
      if (state.pulseLab.playing) {
        stopPulseTimer(); draw(true); break;
      }
      const sim = evaluateRedisPipeline(state.pulseLab.cmdInput, state.pulseLab.db, state.pulseLab.flags);
      const maxSt = sim.interceptAt >= 0 ? sim.interceptAt : 5;
      if (state.pulseLab.step >= maxSt) state.pulseLab.step = 0;
      state.pulseLab.playing = true;
      draw(true);
      pulseTimer = setInterval(() => {
        const sNow = evaluateRedisPipeline(state.pulseLab.cmdInput, state.pulseLab.db, state.pulseLab.flags);
        const cap = sNow.interceptAt >= 0 ? sNow.interceptAt : 5;
        if (state.pulseLab.step < cap) {
          state.pulseLab.step++;
          draw(true);
        } else {
          stopPulseTimer();
          draw(true);
        }
      }, 850);
      break;
    }
    case "arityCmd":
      state.arityLab.cmd = arg; draw(true); break;
    case "arityCount":
      state.arityLab.count = +arg; draw(true); break;
    case "arityToggleEx":
      state.arityLab.trailingEx = !state.arityLab.trailingEx;
      if (state.arityLab.trailingEx && state.arityLab.count < 4) state.arityLab.count = 4;
      draw(true); break;
    case "rehashStep": {
      const rh = state.rehashLab;
      if (rh.rehashidx < 0) break;
      let visitedEmpty = 0;
      while (rh.rehashidx < rh.ht0.length && rh.ht0[rh.rehashidx].length === 0 && visitedEmpty < 10) {
        rh.rehashidx++;
        visitedEmpty++;
      }
      if (rh.rehashidx < rh.ht0.length && rh.ht0[rh.rehashidx].length > 0) {
        const keys = rh.ht0[rh.rehashidx];
        rh.ht0[rh.rehashidx] = [];
        keys.forEach((k, idx) => {
          const targetSlot = (rh.rehashidx * 2 + idx + k.length) % rh.ht1.length;
          rh.ht1[targetSlot].push(k);
        });
        rh.note = `dictRehash(d, 1) 搬迁了 ht[0] 桶 ${rh.rehashidx} 中的 [${keys.join(", ")}] -> 映射至 ht[1] 新槽位（跳过空桶 ${visitedEmpty} 个）。`;
        rh.rehashidx++;
      }
      if (rh.ht0.flat().length === 0) {
        rh.ht0 = rh.ht1;
        rh.ht1 = [];
        rh.rehashidx = -1;
        rh.note = "🎉 旧表 ht[0] 剩余键归零！原 8 桶 ht[1] 正式晋升为新 ht[0]，rehashidx 置回 -1 结束渐进扩容。";
      }
      draw(true);
      break;
    }
    case "rehashInsert": {
      const rh = state.rehashLab;
      const newKey = `k:new_${rh.seq++}`;
      if (rh.rehashidx < 0) {
        rh.ht1 = Array.from({ length: rh.ht0.length * 2 }, () => []);
        rh.rehashidx = 0;
        rh.ht1[newKey.length % rh.ht1.length].push(newKey);
        rh.note = `触发负载阈值开启新一轮 2x 扩容！新键 ${newKey} 直接写入新表 ht[1]，后续操作将分摊搬迁。`;
      } else {
        rh.ht1[(newKey.length + rh.seq) % rh.ht1.length].push(newKey);
        handleAction("rehashStep");
        rh.note = `Rehash 期间新增键 ${newKey} 一律直接写入 ht[1]（确保旧表只减不增），并顺带执行了 1 步搬迁！`;
      }
      draw(true);
      break;
    }
    case "rehashLookup": {
      const rh = state.rehashLab;
      const in0 = rh.ht0.flat()[0];
      const in1 = rh.ht1.flat()[0];
      rh.note = rh.rehashidx >= 0
        ? `双表穿透查询演示：查 "${in0 || "user:42"}" 先扫 ht[0] 命中；若查 "${in1 || "k:new"}" 在 ht[0] 未命中则自动无缝继续查 ht[1]，对外完全透明！`
        : `当前 rehashidx = -1（非扩容期），dictFind 仅需查单张 ht[0] 即可返回。`;
      draw(true);
      break;
    }
    case "rehashReset":
      state.rehashLab = createPresetState("demo").rehashLab; draw(true); break;
    case "designPick":
      state.designLab.choice = +arg; draw(true); break;
    case "setLens":
      state.lensIdx = +arg; draw(true); break;

    /* Part 8 Finale & Obra Dinn Triplet Lock-In */
    case "togglePuzzlePiece": {
      const piece = +arg;
      if (state.puzzleOrder.includes(piece)) {
        state.puzzleOrder = state.puzzleOrder.filter(x => x !== piece);
      } else {
        state.puzzleOrder.push(piece);
      }
      state.puzzleChecked = false;
      draw(true);
      break;
    }
    case "checkPuzzleOrder":
      state.puzzleChecked = true; draw(true); break;
    case "verifyTriplets": {
      state.tripletTried = true;
      const allMatch = TRIPLET_CASES.every(
        c => state.triplets[c.id]?.func === c.correctFunc && state.triplets[c.id]?.outcome === c.correctOutcome
      );
      if (allMatch) {
        state.tripletLocked = true;
        addUnique(state.done, 5); addUnique(state.verified, 5);
        addUnique(state.done, 6); addUnique(state.verified, 6);
        addLog("发现", "完成《奥伯拉丁》三联因果印刻锁死", "准确对齐了 Arity 前置校验、扩展选项语法状态机与 NX 业务门禁三道拦截边界。", 5, "process");
        notify("🏛️ 三联因果推演全部吻合！石刻印章已永久锁死！");
      }
      draw(true);
      break;
    }
    case "resetFinale":
      state.puzzleOrder = []; state.puzzleChecked = false; state.tripletLocked = false; state.tripletTried = false;
      state.triplets = { case_arity: { func: "", outcome: "" }, case_syntax: { func: "", outcome: "" }, case_nx: { func: "", outcome: "" } };
      draw(true); break;

    /* Journal Notes */
    case "setLogFilter":
      state.logFilter = arg; draw(true); break;
    case "openNoteModal":
      openNoteModal(); break;
    case "editNote":
      openNoteModal(+arg); break;
    case "deleteNote":
      state.notes.splice(+arg, 1); draw(true); notify("笔记已移除"); break;
    case "saveNote": {
      const txt = $("#noteBodyInput")?.value.trim();
      if (!txt) { notify("请先输入笔记内容"); break; }
      const item = {
        part: +($("#notePartSelect")?.value || 5),
        text: txt,
        hypothesis: !!$("#noteHypoCheck")?.checked
      };
      if (arg === "") state.notes.unshift(item);
      else state.notes[+arg] = item;
      closeModal();
      state.page = "log";
      state.logFilter = "个人笔记";
      draw();
      notify("笔记已保存至个人认知层");
      break;
    }

    /* AI Memory Compiler */
    case "compilerTab":
      state.compilerTab = +arg; draw(true); break;
    case "mcpTool":
      state.mcpToolIdx = +arg; draw(true); break;
    case "copyCompiled": {
      const content = compileArtifactContent(state.compilerTab || 0);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(content).then(() => notify("✓ 已复制到剪贴板，可直接粘贴至 AGENTS.md 或 MCP 配置"));
      } else {
        notify("当前沙箱限制剪贴板访问，请使用右侧下载按钮或手动复制");
      }
      break;
    }
    case "downloadCompiled": {
      const tab = state.compilerTab || 0;
      const filenames = ["ARCHITECTURE_MEMORY.md", "codequest-mcp-sample.json", "CodeQuest-Redis-StudyPack.md", "codequest-checkpoint-7.2.4.json"];
      const blob = new Blob([compileArtifactContent(tab)], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filenames[tab];
      a.click();
      URL.revokeObjectURL(url);
      notify(`已触发下载：${filenames[tab]}`);
      break;
    }
  }
}

/* ==================== GLOBAL EVENT LISTENERS ==================== */
document.addEventListener("click", e => {
  const btn = e.target.closest("[data-act]");
  if (btn && !btn.disabled) {
    handleAction(btn.dataset.act);
    return;
  }
  const modal = $("#overlay");
  if (e.target === modal && modal.open) {
    const r = modal.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      closeModal();
    }
  }
});

document.addEventListener("input", e => {
  if (e.target.id === "argcRange") {
    state.arityLab.count = +e.target.value;
    draw(true);
  } else if (e.target.id === "scaleSlider") {
    state.designLab.scale = +e.target.value;
    draw(true);
  } else if (e.target.id === "liveCmdInput") {
    stopPulseTimer();
    state.pulseLab.cmdInput = e.target.value;
    const pos = e.target.selectionStart;
    draw(true);
    const nextInput = $("#liveCmdInput");
    if (nextInput) {
      nextInput.focus();
      try { nextInput.setSelectionRange(pos, pos); } catch {}
    }
  } else if (e.target.id === "omniQuery") {
    updateSearchMatches(e.target.value);
  }
});

document.addEventListener("change", e => {
  if (e.target.dataset.tripletCase) {
    const cid = e.target.dataset.tripletCase;
    const field = e.target.dataset.tripletField;
    state.triplets[cid] = state.triplets[cid] || {};
    state.triplets[cid][field] = e.target.value;
    state.tripletTried = false;
    draw(true);
  }
});

document.addEventListener("keydown", e => {
  const modal = $("#overlay");
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openSearchModal();
    return;
  }
  if (e.key === "Escape" && modal?.open) {
    e.preventDefault();
    closeModal();
    return;
  }
  const tag = (e.target.tagName || "").toUpperCase();
  if (modal?.open || e.metaKey || e.ctrlKey || e.altKey || ["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;

  if (state.page === "learn" && /^[123abc]$/i.test(e.key)) {
    const idx = "abc".includes(e.key.toLowerCase()) ? "abc".indexOf(e.key.toLowerCase()) : (+e.key - 1);
    const choices = $$(".choice");
    if (choices[idx] && !choices[idx].disabled) choices[idx].click();
  } else if (e.key.toLowerCase() === "s" && state.current <= 7) {
    openMatuschakSource(QUEST_COURSE[state.current].src, false);
  }
});

window.addEventListener("themechange", () => {
  const hostLight = document.documentElement.classList.contains("light");
  state.theme = hostLight ? "light" : "dark";
  draw(true);
});

/* Initial Boot */
draw(false);
