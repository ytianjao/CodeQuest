/* Data-Driven Dual-Mode Cognitive Map
 * Desktop (>= 981px): Non-overlapping layered grid topology + Sticky Side Inspector
 * Mobile (<= 980px): User-Story Journey grouped vertical timeline flow + Bottom Sheet
 */

function getNodeDisplayName(node) {
  if (progress.aliases[node.id]) return progress.aliases[node.id];
  return node.title;
}

function getNodeStatus(node) {
  if (node.kind === "rumor") {
    return progress.exploredRumors.includes(node.rumor_id) ? "verified" : "rumor";
  }
  const p = node.part;
  if (progress.verified.includes(p)) return "verified";
  if (progress.done.includes(p) || progress.current === p) return "active";
  return "pending";
}

function renderNodeInspector(node) {
  const pack = activePack;
  if (!pack || !node) return "";

  if (node.kind === "rumor") {
    const rumor = (pack.quest.rumors || []).find(r => r.id === node.rumor_id);
    if (!rumor) return "";
    return `
      <span class="eyebrow-quiet" style="color:var(--amber)">支线谜题 · ${esc(rumor.code)}</span>
      <h2 class="inspector-title">${esc(rumor.title)}</h2>
      <span class="inspector-sym">${esc(node.full_sym)}</span>
      <p class="inspector-desc">${formatInlineCode(rumor.summary)}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="inspect-rumor-src" class="btn-primary btn-accent" style="margin-left:0;height:38px;padding:0 16px;font-size:0.85rem" data-act="openRumorSrc:${rumor.id}:${node.symbol_id}">
          查看源码证据 →
        </button>
      </div>
    `;
  }

  const ch = pack.quest.chapters.find(c => c.part === node.part);
  if (!ch) return "";
  const st = getNodeStatus(node);
  const statusText = st === "verified" ? "已通过迁移验证" : st === "active" ? "探索进行中" : "待探索";
  const symEntry = pack.index.entries[node.symbol_id];
  const fileLabel = symEntry ? symEntry.file : "";
  const customAlias = progress.aliases[node.id] || "";

  return `
    <span class="eyebrow-quiet">${pad2(node.part)} · ${statusText}</span>
    <h2 class="inspector-title">${esc(getNodeDisplayName(node))}</h2>
    <span class="inspector-sym">${esc(node.full_sym)}${fileLabel ? " · " + esc(fileLabel) : ""}</span>
    ${ch.user_story ? `<div class="user-story-lead" style="margin-bottom:12px;font-size:0.84rem">${formatInlineCode(ch.user_story)}</div>` : ""}
    <p class="inspector-desc">${formatInlineCode(ch.explain.takeaway)}</p>

    <div class="alias-box">
      <input id="aliasInput" class="alias-input" type="text" maxlength="20" placeholder="添加你的记忆别名…" value="${esc(customAlias)}" aria-label="节点记忆别名" />
      <button id="saveAliasBtn" class="btn-outline" style="height:36px" data-act="saveAlias:${node.id}">保存</button>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="map-goto-lesson" class="btn-primary" style="margin-left:0;height:38px;padding:0 18px;font-size:0.86rem" data-act="gotoLesson:${node.part}">
        进入这一节 →
      </button>
      <button id="map-open-src" class="btn-outline" style="height:38px" data-act="open:${node.symbol_id}">
        查看源码
      </button>
    </div>
  `;
}

function renderMobileChapterNode(ch, nodes) {
  const node = nodes.find(n => n.kind === "main" && n.part === ch.part);
  if (!node) return "";
  const st = getNodeStatus(node);
  const rumors = nodes.filter(r => r.kind === "rumor" && r.parent_part === ch.part);
  return `
    <div class="mflow-item ${st === "verified" ? "verified" : ""} ${progress.current === ch.part ? "current" : ""}">
      <span class="mflow-dot" aria-hidden="true"></span>
      <button id="mflow-node-${ch.part}" class="mflow-card" data-act="openNodeSheet:${node.id}">
        <div style="min-width:0">
          <div style="font-family:var(--mono);font-size:0.73rem;color:var(--text-tertiary)">
            ${pad2(ch.part)} · ${esc(node.full_sym)}
          </div>
          <div style="font-weight:650;font-size:0.96rem;margin-top:2px">
            ${esc(getNodeDisplayName(node))}
          </div>
        </div>
        <span style="color:${st === "verified" ? "var(--accent)" : "var(--text-tertiary)"};font-size:0.85rem">
          ${st === "verified" ? "✓" : "›"}
        </span>
      </button>
      ${rumors.map(r => `
        <button id="mflow-rumor-${r.rumor_id}" class="mflow-branch" data-act="openNodeSheet:${r.id}">
          <span>? ${esc(r.mobile_title || r.title)}</span>
          <span style="color:var(--amber)">›</span>
        </button>
      `).join("")}
    </div>
  `;
}

function renderAtlasPage() {
  const pack = activePack;
  if (!pack) return "";

  const nodes = pack.atlas.nodes || [];
  const edges = pack.atlas.edges || [];
  const tracks = pack.manifest.tracks || [];
  const totalCh = pack.quest.chapters.length;
  const defaultId = "n" + Math.min(progress.current, totalCh);
  const selectedNode = nodes.find(n => n.id === progress.selectedAtlasNode) || nodes.find(n => n.id === defaultId) || nodes[0];
  const nodeById = Object.fromEntries(nodes.map(n => [n.id, n]));
  const canvasH = pack.atlas.canvas_height || 960;

  const mobileContent = tracks.length
    ? tracks.map(t => {
        const chs = pack.quest.chapters.filter(c => c.track_id === t.id);
        if (!chs.length) return "";
        return `
          <div class="mflow-track-head">
            <strong>${esc(t.title)}</strong>
            <span>${esc(t.summary)}</span>
          </div>
          ${chs.map(ch => renderMobileChapterNode(ch, nodes)).join("")}
        `;
      }).join("")
    : pack.quest.chapters.map(ch => renderMobileChapterNode(ch, nodes)).join("");

  return `
    <section class="map-shell stage-focus">
      <div class="map-header">
        <div>
          <h1>${esc(pack.quest.quest_title)}</h1>
          <p>${esc(pack.manifest.tagline)}</p>
        </div>
        <div class="map-legend" aria-label="节点状态图例">
          <span><i class="dot-verified"></i>已验证 (${progress.verified.length}/${totalCh})</span>
          <span><i class="dot-active"></i>当前主线</span>
          <span><i class="dot-rumor"></i>支线探秘</span>
        </div>
      </div>

      <!-- Desktop Symmetric Non-Overlapping Grid Topology -->
      <div class="map-desktop-grid">
        <div class="map-canvas" id="atlasCanvas" style="height:${canvasH}px">
          <svg class="map-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            ${edges.map(e => {
              const a = nodeById[e.from];
              const b = nodeById[e.to];
              if (!a || !b) return "";
              const stroke = e.rumor ? "var(--amber)" : "var(--border-strong)";
              const dash = e.rumor ? "1.4 1.2" : "none";
              return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="0.32" stroke-dasharray="${dash}" />`;
            }).join("")}
          </svg>

          ${nodes.map(n => {
            const st = getNodeStatus(n);
            const isSel = selectedNode && n.id === selectedNode.id;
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
                  <span>${n.kind === "rumor" ? "? 支线" : pad2(n.part)}</span>
                  <span>${st === "verified" ? "✓" : ""}</span>
                </span>
                <span class="node-name">${esc(getNodeDisplayName(n))}</span>
                <span class="node-sym">${esc(n.short_sym)}</span>
              </button>
            `;
          }).join("")}
        </div>

        <aside class="map-inspector" aria-label="节点详情">
          ${renderNodeInspector(selectedNode)}
        </aside>
      </div>

      <!-- Mobile Native Vertical User-Story Timeline -->
      <div class="map-mobile-flow" aria-label="用户故事动线拓扑">
        ${mobileContent}
      </div>
    </section>
  `;
}
