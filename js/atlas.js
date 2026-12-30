/* Living Fog-of-War Cognitive Atlas Engine (CodeQuest × CodeWilds Fusion)
 * Supports Z0 Heatmap Radar / Z1 Rumor & Fog Territory / Z2 Control & Data Flow Blueprint,
 * Drag-to-Pin Mental Map Preservation, Dual-Layer User Semantic Aliases, Transitive Bridges & Knowledge Time Machine!
 */

function getNodePos(node) {
  const custom = state.pinnedCoords[node.id];
  return custom || { x: node.x, y: node.y };
}

function getEffectiveSnapshotState(node) {
  const tm = state.atlasTime; // 0: Day 0 (3 beacons), 1: Early (Parts 1-2), 2: Live current progress, 3: Mastered preview
  const doneList = tm === 0 ? [] : tm === 1 ? [1, 2] : tm === 3 ? [1, 2, 3, 4, 5, 6, 7] : state.done;
  const verList = tm === 0 ? [] : tm === 1 ? [1] : tm === 3 ? [1, 2, 3, 4, 5, 6, 7] : state.verified;

  if (node.kind === "fog") return "fog";
  if (node.kind === "rumor") {
    if (tm === 0) return "hidden";
    if (tm === 1 && node.parentPart > 2) return "hidden";
    if (tm === 3 || state.exploredRumors.includes(node.id)) return "explored";
    if (doneList.includes(node.parentPart) || state.current === node.parentPart) return "rumor";
    return "fog";
  }

  // Mainline node
  if (tm === 0) {
    return [1, 3, 5].includes(node.part) ? "explored" : "rumor";
  }
  if (verList.includes(node.part)) return "mastered";
  if (doneList.includes(node.part) || state.current === node.part) return "explored";
  const prevDone = node.part === 1 || doneList.includes(node.part - 1) || state.current === node.part - 1;
  return prevDone ? "rumor" : "fog";
}

function renderAtlasPage() {
  const z = state.atlasZoomLevel || "Z1";
  const selectedId = state.selectedAtlasNode || ("n" + Math.min(state.current, 7));
  const selectedNode = ATLAS_INITIAL_NODES.find(n => n.id === selectedId) || ATLAS_INITIAL_NODES[4];
  const timeLabels = ["t0 · 初入仓库 (3 信标点亮)", "t1 · 攻克连接与协议层", "t2 · 我的当前实时认知态", "t3 · 全链路石刻印刻态预览"];

  return `
    <div class="page-title">
      <div>
        <div class="eyebrow">${REDIS_LOGO_SVG} Redis 7.2.4 <span>· 迷雾认知地图 (Cognitive Atlas)</span></div>
        <h1>你的代码语义领地图</h1>
        <p class="lede">融合《星际拓荒》传闻模式与空间记忆守恒：拖动任意卡片即可锁定个人空间坐标（<code>📌 Pinned</code>），赋予你自己的业务黑话别名。</p>
      </div>
      <div class="actions">
        <button class="secondary" data-act="page:learn">${icon("compass", 16)} 回到主线学习</button>
      </div>
    </div>

    <div class="atlas-toolbar">
      <div class="segments" role="group" aria-label="四级离散语义缩放">
        <button class="${z === "Z0" ? "selected" : ""}" data-act="atlasZ:Z0">Z0 · 模块热力雷达</button>
        <button class="${z === "Z1" ? "selected" : ""}" data-act="atlasZ:Z1">Z1 · 认知传闻领地 (默认)</button>
        <button class="${z === "Z2" ? "selected" : ""}" data-act="atlasZ:Z2">Z2 · 控制流与数据流蓝图</button>
      </div>
      <div class="actions">
        ${z !== "Z0" ? `
          <button class="soft" data-act="atlasScale:-0.1" title="缩小视图">－</button>
          <span class="badge mono">${Math.round((state.atlasScale || 1) * 100)}%</span>
          <button class="soft" data-act="atlasScale:0.1" title="放大视图">＋</button>
          <button class="soft" data-act="atlasResetLayout">${icon("redo", 14)} 复位坐标</button>
        ` : ""}
      </div>
    </div>

    <div class="map-layout">
      <div>
        <div class="panel atlas-stage ${z === "Z0" ? "is-z0" : ""}" id="atlasStage" aria-label="交互式认知地图画布">
          <div class="atlas-hud">
            <div class="atlas-legend">
              <span><i class="legend-dot" style="background:var(--mint)"></i>石刻印刻 (已独立验证)</span>
              <span><i class="legend-dot" style="background:var(--sky)"></i>踏勘态 (<b style="color:var(--amber)">*</b> 仍有暗流)</span>
              <span><i class="legend-dot" style="background:var(--amber)"></i>? 传闻悬念卡</span>
              <span><i class="legend-dot" style="background:var(--muted)"></i>迷雾边界</span>
            </div>
            ${state.atlasTime !== 2 ? `<span class="badge amber">时间机器回放中 · ${esc(timeLabels[state.atlasTime])}</span>` : `<span class="badge mint">实时同步 · 支持拖拽锚定</span>`}
          </div>

          ${z === "Z0" ? renderZ0Treemap() : renderZ1Z2Canvas(z, selectedId)}
        </div>

        <div class="panel time-machine">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="color:var(--mint)">${icon("clock", 18)}</span>
            <strong style="font-size:0.88rem">认知时间机器 (Time Machine)</strong>
            <span class="smallcap">拖动回看你的心智模型如何从 3 个着陆信标生长为完整体系</span>
          </div>
          <div class="segments">
            ${["Day 0 信标", "协议层初探", "当前实时", "全满贯预览"].map((label, idx) => `
              <button class="${state.atlasTime === idx ? "selected" : ""}" data-act="atlasTime:${idx}">${label}</button>
            `).join("")}
          </div>
        </div>
      </div>

      ${renderAtlasInspector(selectedNode)}
    </div>

    ${renderTransitiveBridgesSection()}
  `;
}

function renderZ0Treemap() {
  const selMod = state.selectedZ0 || "m_srv";
  return `
    <div class="z0-grid">
      ${ATLAS_Z0_MODULES.map(m => {
        const spanNum = m.span === "col-span-4" ? 4 : 6;
        return `
          <button class="z0-tile ${m.heat} ${selMod === m.id ? "selected" : ""}" style="grid-column: span ${spanNum}" data-act="selectZ0:${m.id}">
            <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:6px">
              <span class="badge mono" style="font-size:0.7rem">${esc(m.loc)}</span>
              <span style="font-size:0.74rem;color:${m.part ? "var(--mint)" : "var(--amber)"}">${esc(m.status)}</span>
            </div>
            <div style="margin-top:10px">
              <strong style="font-size:0.98rem;color:var(--text);display:block">${esc(m.name)}</strong>
              <code style="font-size:0.75rem;color:var(--dim)">${esc(m.files)}</code>
              <p style="font-size:0.79rem;color:var(--text-soft);margin-top:6px;line-height:1.5">${esc(m.desc)}</p>
            </div>
          </button>
        `;
      }).join("")}
    </div>
  `;
}

function renderZ1Z2Canvas(z, selectedId) {
  const visibleNodes = ATLAS_INITIAL_NODES.filter(n => getEffectiveSnapshotState(n) !== "hidden");
  const visibleIds = new Set(visibleNodes.map(n => n.id));
  const scale = state.atlasScale || 1;
  const panX = state.atlasPan?.x || 0;
  const panY = state.atlasPan?.y || 0;

  // Build transitive bridge custom edges pinned from Matuschak drawer
  const customBridges = (state.summaries || []).map((s, idx) => {
    const firstPart = SOURCES[s.ids[0]]?.part || 4;
    const lastPart = SOURCES[s.ids[s.ids.length - 1]]?.part || 6;
    const fromId = "n" + firstPart;
    const toId = firstPart === lastPart ? (lastPart < 7 ? "n" + (lastPart + 1) : "n7") : ("n" + lastPart);
    return { idx, from: fromId, to: toId, count: s.ids.length, text: s.text };
  });

  return `
    <div class="atlas-viewport" id="atlasViewport" style="transform: translate(${panX}px, ${panY}px) scale(${scale})">
      <svg class="atlas-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <marker id="arrowMint" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#7ee2b8"/>
          </marker>
          <marker id="arrowSky" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#8ebae6"/>
          </marker>
          <marker id="arrowAmber" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#e7bc70"/>
          </marker>
        </defs>
        ${ATLAS_EDGES.filter(e => visibleIds.has(e.from) && visibleIds.has(e.to)).map(e => {
          const p1 = getNodePos(ATLAS_INITIAL_NODES.find(n => n.id === e.from));
          const p2 = getNodePos(ATLAS_INITIAL_NODES.find(n => n.id === e.to));
          const isData = z === "Z2" && e.flow === "data";
          const isRumor = e.flow === "rumor" || e.flow === "fog";
          const stroke = isRumor ? "#e7bc70" : isData ? "#7ee2b8" : "#8ebae6";
          const dash = isRumor ? "1.3 1.1" : isData ? "2.2 1.2" : "none";
          const width = isRumor ? "0.32" : "0.44";
          const marker = isRumor ? "url(#arrowAmber)" : isData ? "url(#arrowMint)" : "url(#arrowSky)";
          return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}" stroke-opacity="0.78" marker-end="${marker}" />`;
        }).join("")}
        ${customBridges.map(b => {
          const nA = ATLAS_INITIAL_NODES.find(n => n.id === b.from);
          const nB = ATLAS_INITIAL_NODES.find(n => n.id === b.to);
          if (!nA || !nB) return "";
          const p1 = getNodePos(nA), p2 = getNodePos(nB);
          const midY = Math.max(8, Math.min(92, (p1.y + p2.y) / 2 - 11));
          return `<path d="M ${p1.x} ${p1.y} Q ${(p1.x + p2.x) / 2} ${midY} ${p2.x} ${p2.y}" fill="none" stroke="#8ebae6" stroke-width="0.45" stroke-dasharray="1.6 1" marker-end="url(#arrowSky)"/>`;
        }).join("")}
      </svg>

      ${ATLAS_EDGES.filter(e => visibleIds.has(e.from) && visibleIds.has(e.to)).map(e => {
        const p1 = getNodePos(ATLAS_INITIAL_NODES.find(n => n.id === e.from));
        const p2 = getNodePos(ATLAS_INITIAL_NODES.find(n => n.id === e.to));
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const prefix = z === "Z2" ? (e.flow === "data" ? "[数据] " : e.flow === "control" ? "[控制] " : "") : "";
        return `<span class="edge-scent" style="left:${mx}%;top:${my}%">${esc(prefix + e.scent)}</span>`;
      }).join("")}

      ${customBridges.map(b => {
        const nA = ATLAS_INITIAL_NODES.find(n => n.id === b.from);
        const nB = ATLAS_INITIAL_NODES.find(n => n.id === b.to);
        if (!nA || !nB) return "";
        const p1 = getNodePos(nA), p2 = getNodePos(nB);
        const mx = (p1.x + p2.x) / 2;
        const my = Math.max(10, Math.min(90, (p1.y + p2.y) / 2 - 10));
        return `<button class="edge-scent bridge-pill" style="left:${mx}%;top:${my}%" data-act="inspectBridge:${b.idx}">跨层桥接 · 折叠 ${b.count} 跳</button>`;
      }).join("")}

      ${visibleNodes.map(n => {
        const pos = getNodePos(n);
        const st = getEffectiveSnapshotState(n);
        const isPinned = !!state.pinnedCoords[n.id] || !!state.aliases[n.id];
        const courseItem = n.part ? QUEST_COURSE[n.part] : null;
        const userAlias = state.aliases[n.id];
        const displayTitle = n.kind === "main"
          ? (userAlias || (z === "Z2" ? n.sym.split(" ")[0] : courseItem.defaultAlias))
          : n.title;
        const subLine = n.kind === "main"
          ? `P0${n.part} · ${courseItem.title} (${n.file})`
          : n.sym;
        const hasDarkStar = n.kind === "main" && st !== "fog" && courseItem.darkCount > 0 && !state.exploredDarkParts.includes(n.part);

        return `
          <div class="atlas-node state-${st} ${selectedId === n.id ? "selected" : ""}"
               style="left:${pos.x}%;top:${pos.y}%"
               data-node-id="${n.id}"
               data-act="atlasNode:${n.id}"
               role="button"
               tabindex="0">
            <div class="node-top-row">
              <span>${st === "mastered" ? "✓ 已印刻" : st === "explored" ? "● 踏勘中" : st === "rumor" ? "? 传闻线索" : "◌ 迷雾边界"}</span>
              <span style="display:inline-flex;gap:4px;align-items:center">
                ${isPinned ? `<span title="空间坐标/别名已锚定">📌</span>` : ""}
                ${hasDarkStar ? `<span class="node-star-badge" title="尚有 ${courseItem.darkCount} 条暗流分支未探明">*${courseItem.darkCount}</span>` : ""}
              </span>
            </div>
            <div class="node-alias">${esc(displayTitle)}</div>
            <div class="node-sym">${esc(subLine)}</div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderAtlasInspector(node) {
  if (state.atlasZoomLevel === "Z0") {
    const mod = ATLAS_Z0_MODULES.find(m => m.id === (state.selectedZ0 || "m_srv")) || ATLAS_Z0_MODULES[2];
    return `
      <aside class="panel map-detail">
        <div class="eyebrow">Z0 宏观热力雷达 · ${esc(mod.loc)}</div>
        <h2>${esc(mod.name)}</h2>
        <code style="font-size:0.82rem;color:var(--sky)">${esc(mod.files)}</code>
        <p class="lede" style="font-size:0.92rem">${tagCodeTerms(mod.desc)}</p>
        <div class="audit-item">
          <strong>准备与边界契约：</strong>
          <p style="color:var(--dim);margin-top:4px">${esc(mod.status)}。${mod.part ? "已纳入首条 SET 行为主线三环证据范围。" : "属于三环外持久化/分布式子系统，不会伪装为已覆盖，可按需触发下一阶段增量扩展。"}</p>
        </div>
        ${mod.part ? `<button class="primary" style="width:100%" data-act="lesson:${mod.part}">${icon("compass", 16)} 进入关联主线 (Part 0${mod.part})</button>` : `<button class="secondary" style="width:100%" data-act="atlasZ:Z1">切回 Z1 认知传闻领地</button>`}
      </aside>
    `;
  }

  const st = getEffectiveSnapshotState(node);
  const courseItem = node.part ? QUEST_COURSE[node.part] : null;
  const srcObj = SOURCES[node.src];
  const aliasVal = state.aliases[node.id] || "";

  return `
    <aside class="panel map-detail" aria-live="polite">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="badge ${st === "mastered" ? "mint" : st === "rumor" ? "amber" : "sky"}">
          ${st === "mastered" ? "石刻印刻态 · 独立迁移已验证" : st === "explored" ? "踏勘态 · 已接触机制" : st === "rumor" ? "传闻态 · 高气味悬念节点" : "知识迷雾 · 边界披露"}
        </span>
        ${state.pinnedCoords[node.id] ? `<span class="badge mono">📌 坐标已锁定</span>` : ""}
      </div>

      <div>
        <h2 style="font-size:1.25rem">${esc(courseItem ? (aliasVal || courseItem.defaultAlias) : node.title)}</h2>
        <code style="font-size:0.79rem;color:var(--dim)">${esc(node.sym)}</code>
      </div>

      <p class="lede" style="font-size:0.92rem">
        ${tagCodeTerms(courseItem ? (state.done.includes(node.part) ? courseItem.why : courseItem.question + " —— " + courseItem.hint) : (srcObj ? srcObj.desc : ""))}
      </p>

      ${node.kind === "main" ? `
        <div style="background:var(--panel-2);border:1px solid var(--line);border-radius:10px;padding:12px">
          <label for="aliasInput" style="font-size:0.78rem;color:var(--dim);display:block;margin-bottom:6px">
            赋予你的双层业务黑话别名（激活生成效应 &amp; 锁定地标）：
          </label>
          <div style="display:flex;gap:7px">
            <input id="aliasInput" type="text" maxlength="28" value="${esc(aliasVal)}" placeholder="${esc(courseItem.defaultAlias)}" style="padding:7px 10px;font-size:0.85rem" />
            <button class="soft" data-act="saveAlias:${node.id}">印刻</button>
          </div>
        </div>
      ` : ""}

      ${srcObj?.darkCurrents?.length ? `
        <div style="background:var(--amber-surface);border:1px solid var(--amber-border);border-radius:10px;padding:12px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong style="font-size:0.82rem;color:var(--amber)">* 尚未探明的暗流分支 (${srcObj.darkCurrents.length})</strong>
            ${node.part && !state.exploredDarkParts.includes(node.part) ? `<button class="link" style="font-size:0.76rem;color:var(--amber);min-height:24px" data-act="clearDark:${node.part}">标记已踏勘</button>` : ""}
          </div>
          <ul style="padding-left:17px;margin-top:6px;font-size:0.81rem;color:var(--text-soft);display:grid;gap:4px">
            ${srcObj.darkCurrents.map(d => `<li>${esc(d)}</li>`).join("")}
          </ul>
        </div>
      ` : ""}

      <div style="display:grid;gap:8px;margin-top:4px">
        <button class="soft" style="width:100%;justify-content:flex-start;padding:10px 13px" data-act="open:${node.src}">
          ${icon("code", 16)} <span>打开 Matuschak 源码栈：<code>${esc(srcObj?.symbol || node.src)}</code></span>
        </button>
        ${node.branch ? `
          <button class="primary" style="width:100%" data-act="branch:${node.branch}">
            ${icon("branch", 16)} 启动支线侦探调查 (${esc(RUMOR_BRANCHES[node.branch].code)})
          </button>
        ` : node.part ? `
          <button class="primary" style="width:100%" data-act="lesson:${node.part}">
            ${icon("compass", 16)} ${state.done.includes(node.part) ? `回顾第 0${node.part} 节主线` : `进入第 0${node.part} 节主动探索`}
          </button>
        ` : ""}
      </div>
    </aside>
  `;
}

function renderTransitiveBridgesSection() {
  const list = state.summaries || [];
  return `
    <div style="margin-top:26px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
        <div>
          <h2 style="font-size:1.18rem">已拓印的跨层路径桥接 (Transitive Bridges)</h2>
          <p class="smallcap">在 Matuschak 源码抽屉深挖多层调用链后点击「拓印跨层摘要」，中间胶水函数自动折叠于此，不污染主画布。</p>
        </div>
        ${list.length ? `<button class="link" data-act="undoBridge">${icon("redo", 14)} 撤销最近一条拓印</button>` : ""}
      </div>
      ${list.length ? list.map((item, idx) => `
        <div class="panel" style="padding:16px 20px;margin-bottom:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px">
            <span class="badge sky mono">桥接边 #${list.length - idx} · 折叠 ${item.ids.length} 处源码符号</span>
            <span class="smallcap">Snapshot ${REDIS_SNAPSHOT.tag}</span>
          </div>
          <p style="font-size:0.92rem;color:var(--text-soft);white-space:pre-wrap">${esc(item.text)}</p>
          <details style="margin-top:8px">
            <summary style="cursor:pointer;color:var(--sky);font-size:0.84rem">展开完整真实调用链（不隐藏权限/错误转换语义）</summary>
            <div class="actions" style="margin-top:8px">
              ${item.ids.map(id => `<button class="soft" data-act="open:${id}"><code>${esc(SOURCES[id]?.symbol || id)}</code></button>`).join(`<span>${icon("right", 14)}</span>`)}
            </div>
          </details>
        </div>
      `).join("") : `
        <div class="panel" style="padding:18px 22px;color:var(--dim);font-size:0.9rem;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <span>尚未拓印自定义跨层路径。打开任意「源码证据」顺着信息气味连线连续追踪 2–4 层函数，即可一键拓印上墙！</span>
          <button class="soft" data-act="open:process">${icon("code", 15)} 立即体验：从 processCommand 深挖</button>
        </div>
      `}
    </div>
  `;
}

/* Pointer Drag-to-Pin & Canvas Panning Controller */
function bindAtlasPointerEvents() {
  const stage = document.getElementById("atlasStage");
  if (!stage || state.atlasZoomLevel === "Z0") return;

  let dragNodeId = null;
  let isPanning = false;
  let startX = 0, startY = 0;
  let origX = 0, origY = 0;
  let moved = false;

  stage.onpointerdown = e => {
    const nodeEl = e.target.closest(".atlas-node");
    if (e.target.closest(".atlas-hud") || e.target.closest(".bridge-pill")) return;
    startX = e.clientX;
    startY = e.clientY;
    moved = false;

    if (nodeEl) {
      dragNodeId = nodeEl.dataset.nodeId;
      const nodeObj = ATLAS_INITIAL_NODES.find(n => n.id === dragNodeId);
      const pos = getNodePos(nodeObj);
      origX = pos.x;
      origY = pos.y;
      nodeEl.setPointerCapture(e.pointerId);
    } else {
      isPanning = true;
      origX = state.atlasPan?.x || 0;
      origY = state.atlasPan?.y || 0;
      stage.setPointerCapture(e.pointerId);
    }
  };

  stage.onpointermove = e => {
    if (!dragNodeId && !isPanning) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
    if (!moved) return;

    if (dragNodeId) {
      const rect = stage.getBoundingClientRect();
      const scale = state.atlasScale || 1;
      const nx = Math.max(8, Math.min(92, origX + (dx / (rect.width * scale)) * 100));
      const ny = Math.max(12, Math.min(90, origY + (dy / (rect.height * scale)) * 100));
      state.pinnedCoords[dragNodeId] = { x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10 };
      draw(true);
    } else if (isPanning) {
      state.atlasPan = { x: Math.round(origX + dx), y: Math.round(origY + dy) };
      const vp = document.getElementById("atlasViewport");
      if (vp) vp.style.transform = `translate(${state.atlasPan.x}px, ${state.atlasPan.y}px) scale(${state.atlasScale || 1})`;
    }
  };

  stage.onpointerup = () => {
    if (dragNodeId && moved) {
      state.suppressNextClick = true;
      state.selectedAtlasNode = dragNodeId;
      saveState();
      notify("📌 已锁定该节点空间坐标（增量布局不再挪动它）");
      draw(true);
    } else if (isPanning && moved) {
      saveState();
    }
    dragNodeId = null;
    isPanning = false;
  };
}
