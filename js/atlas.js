/* Minimalist Cognitive Map (Desktop Symmetric 3x3 Topology + Mobile Vertical Flow)
 * Zero overlapping nodes, opaque card surfaces over SVG edges, effortless one-tap inspection.
 */

const CLEAN_MAP_NODES = [
  { id: "n1", kind: "main", part: 1, x: 18, y: 18, sym: "createClient", fullSym: "createClient → readQueryFromClient", src: "connection" },
  { id: "n2", kind: "main", part: 2, x: 50, y: 18, sym: "processMultibulk", fullSym: "processMultibulkBuffer", src: "argv" },
  { id: "n3", kind: "main", part: 3, x: 82, y: 18, sym: "aeProcessEvents", fullSym: "aeProcessEvents / aeApiPoll", src: "event" },
  { id: "n4", kind: "main", part: 4, x: 18, y: 50, sym: "lookupCommand", fullSym: "lookupCommandLogic", src: "lookup" },
  { id: "n5", kind: "main", part: 5, x: 50, y: 50, sym: "commandCheckArity", fullSym: "processCommand · commandCheckArity", src: "process" },
  { id: "n6", kind: "main", part: 6, x: 82, y: 50, sym: "setGenericCommand", fullSym: "setCommand → setGenericCommand", src: "generic" },
  { id: "r_rehash", kind: "rumor", branch: "rehash", parentPart: 4, x: 18, y: 82, title: "渐进式字典扩容", mobileTitle: "千万级字典扩容为何不卡死？", sym: "dictRehash · dict.c", src: "rehash" },
  { id: "r_expire", kind: "rumor", branch: "expire", parentPart: 6, x: 50, y: 82, title: "双轨过期键驱逐", mobileTitle: "过期 Key 为何不立即释放？", sym: "activeExpireCycle", src: "expire" },
  { id: "n7", kind: "main", part: 7, x: 82, y: 82, sym: "addReply → Write", fullSym: "addReply → connWrite", src: "send" }
];

const CLEAN_MAP_EDGES = [
  { from: "n1", to: "n2", rumor: false },
  { from: "n2", to: "n3", rumor: false },
  { from: "n3", to: "n4", rumor: false, curveS: true },
  { from: "n4", to: "n5", rumor: false },
  { from: "n5", to: "n6", rumor: false },
  { from: "n6", to: "n7", rumor: false },
  { from: "n4", to: "r_rehash", rumor: true },
  { from: "n6", to: "r_expire", rumor: true }
];

function getMapNodeTitle(node) {
  if (state.aliases[node.id]) return state.aliases[node.id];
  if (node.kind === "main") return QUEST_COURSE[node.part].title;
  return node.title;
}

function getMapNodeStatus(node) {
  if (node.kind === "rumor") {
    return state.exploredRumors.includes(node.branch) ? "verified" : "rumor";
  }
  if (state.verified.includes(node.part)) return "verified";
  if (state.done.includes(node.part) || state.current === node.part) return "active";
  return "pending";
}

function renderInspectorContent(node) {
  const isRumor = node.kind === "rumor";
  const status = getMapNodeStatus(node);
  const customAlias = state.aliases[node.id] || "";
  const title = getMapNodeTitle(node);

  if (isRumor) {
    const branch = RUMOR_BRANCHES[node.branch];
    return `
      <span class="eyebrow-quiet" style="color:var(--amber)">支线谜题 · ${esc(branch.code)}</span>
      <h2 class="inspector-title">${esc(branch.title)}</h2>
      <span class="inspector-sym">${esc(node.sym)}</span>
      <p class="inspector-desc">${formatInlineCode(branch.summary)}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="inspect-rumor-src" class="btn-primary btn-accent" style="margin-left:0;height:38px;padding:0 16px;font-size:0.85rem" data-act="openRumorSrc:${node.branch}:${node.src}">
          查看源码证据 →
        </button>
      </div>
    `;
  }

  const lesson = QUEST_COURSE[node.part];
  const statusText = status === "verified" ? "已通过迁移验证" : status === "active" ? "探索进行中" : "待探索";

  return `
    <span class="eyebrow-quiet">0${node.part} · ${statusText}</span>
    <h2 class="inspector-title">${esc(title)}</h2>
    <span class="inspector-sym">${esc(node.fullSym || node.sym)} · ${esc(SOURCES[node.src].file)}</span>
    <p class="inspector-desc">${formatInlineCode(lesson.why)}</p>

    <div class="alias-box">
      <input id="aliasInput" class="alias-input" type="text" maxlength="20" placeholder="添加你的记忆别名…" value="${esc(customAlias)}" aria-label="节点记忆别名" />
      <button id="saveAliasBtn" class="btn-outline" style="height:36px" data-act="saveAlias:${node.id}">保存</button>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="map-goto-lesson" class="btn-primary" style="margin-left:0;height:38px;padding:0 18px;font-size:0.86rem" data-act="gotoLesson:${node.part}">
        进入这一节 →
      </button>
      <button id="map-open-src" class="btn-outline" style="height:38px" data-act="open:${node.src}">
        查看源码
      </button>
    </div>
  `;
}

function renderAtlasPage() {
  const selId = state.selectedAtlasNode || ("n" + Math.min(state.current, 7));
  const selectedNode = CLEAN_MAP_NODES.find(n => n.id === selId) || CLEAN_MAP_NODES[0];
  const nodeById = Object.fromEntries(CLEAN_MAP_NODES.map(n => [n.id, n]));

  return `
    <section class="map-shell stage-focus">
      <div class="map-header">
        <div>
          <h1>一条命令的旅程</h1>
          <p>点击任意节点查看核心机制、标记个人别名或直达对应源码。</p>
        </div>
        <div class="map-legend" aria-label="节点状态图例">
          <span><i class="dot-verified"></i>已验证 (${state.verified.length}/7)</span>
          <span><i class="dot-active"></i>当前主线</span>
          <span><i class="dot-rumor"></i>支线谜题</span>
        </div>
      </div>

      <!-- Desktop Clean 3x3 Topological Canvas + Side Inspector -->
      <div class="map-desktop-grid">
        <div class="map-canvas" id="atlasCanvas">
          <svg class="map-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            ${CLEAN_MAP_EDGES.map(e => {
              const a = nodeById[e.from];
              const b = nodeById[e.to];
              const stroke = e.rumor ? "var(--amber)" : "var(--border-strong)";
              const dash = e.rumor ? "1.4 1.2" : "none";
              if (e.curveS) {
                return `<path d="M ${a.x} ${a.y + 5} C ${a.x} 35, ${b.x} 33, ${b.x} ${b.y - 5}" fill="none" stroke="${stroke}" stroke-width="0.38" />`;
              }
              return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="0.4" stroke-dasharray="${dash}" />`;
            }).join("")}
          </svg>

          ${CLEAN_MAP_NODES.map(n => {
            const st = getMapNodeStatus(n);
            const isSel = n.id === selectedNode.id;
            const cls = [
              "map-node",
              isSel ? "selected" : "",
              st === "verified" ? "is-verified" : "",
              n.kind === "rumor" ? "is-rumor" : "",
              st === "pending" ? "is-fog" : ""
            ].filter(Boolean).join(" ");

            return `
              <button id="map-node-${n.id}" class="${cls}" style="left:${n.x}%;top:${n.y}%" data-act="selectNode:${n.id}">
                <span class="node-step">
                  <span>${n.kind === "rumor" ? "? 支线" : "0" + n.part}</span>
                  <span>${st === "verified" ? "✓" : ""}</span>
                </span>
                <span class="node-name">${esc(getMapNodeTitle(n))}</span>
                <span class="node-sym">${esc(n.sym)}</span>
              </button>
            `;
          }).join("")}
        </div>

        <aside class="map-inspector" aria-label="节点详情">
          ${renderInspectorContent(selectedNode)}
        </aside>
      </div>

      <!-- Mobile Native Vertical Topological Timeline -->
      <div class="map-mobile-flow" aria-label="主线流程拓扑">
        ${PART_IDS.map(part => {
          const node = nodeById["n" + part];
          const st = getMapNodeStatus(node);
          const rumor = CLEAN_MAP_NODES.find(r => r.kind === "rumor" && r.parentPart === part);
          return `
            <div class="mflow-item ${st === "verified" ? "verified" : ""} ${state.current === part ? "current" : ""}">
              <span class="mflow-dot" aria-hidden="true"></span>
              <button id="mflow-node-${part}" class="mflow-card" data-act="openNodeSheet:${node.id}">
                <div style="min-width:0">
                  <div style="font-family:var(--mono);font-size:0.73rem;color:var(--text-tertiary)">
                    0${part} · ${esc(node.fullSym || node.sym)}
                  </div>
                  <div style="font-weight:650;font-size:0.96rem;margin-top:2px">
                    ${esc(getMapNodeTitle(node))}
                  </div>
                </div>
                <span style="color:${st === "verified" ? "var(--accent)" : "var(--text-tertiary)"};font-size:0.85rem">
                  ${st === "verified" ? "✓" : "›"}
                </span>
              </button>
              ${rumor ? `
                <button id="mflow-rumor-${rumor.branch}" class="mflow-branch" data-act="openNodeSheet:${rumor.id}">
                  <span>? ${esc(rumor.mobileTitle || rumor.title)}</span>
                  <span style="color:var(--amber)">›</span>
                </button>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>
    </section>
  `;
}
