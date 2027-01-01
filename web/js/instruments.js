/* Declarative Renderer for all 5 Deterministic Instrument Templates
 * Driven 100% by `chapter.activity.instrument` JSON from `pack/*` branches.
 */

function evalProbeFormula(formula, n) {
  if (formula === "const_1") return 1;
  if (formula === "log2_n") return Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));
  if (formula === "n") return n;
  return Math.max(1, Math.ceil(n / 2));
}

function renderDeclarativeInstrument(part, inst) {
  if (!inst || !inst.kind) return "";
  const ist = getInstState(part);

  if (inst.kind === "timeline_state") {
    const steps = inst.steps || [];
    const idx = Math.min(steps.length - 1, Math.max(0, ist.step || 0));
    const cur = steps[idx] || { tab: "", headline: "", description: "" };
    return `
      <div class="instrument" id="inst-part-${part}">
        <div class="seg-group" role="group">
          ${steps.map((s, i) => `
            <button id="tl-step-${part}-${i}" class="${i === idx ? "active" : ""}" data-act="instStep:${part}:${i}">${esc(s.tab)}</button>
          `).join("")}
        </div>
        <div class="state-card">
          <span class="state-headline">${esc(cur.headline)}</span>
          <p class="state-desc">${formatInlineCode(cur.description)}</p>
        </div>
      </div>
    `;
  }

  if (inst.kind === "frame_slicer") {
    const frames = inst.frames || [];
    const idx = Math.min(frames.length - 1, Math.max(0, ist.step || 0));
    const cur = frames[idx] || { token: "", headline: "", description: "" };
    return `
      <div class="instrument" id="inst-part-${part}">
        <div class="resp-bar" role="group" aria-label="点击查看各协议/词法切片">
          ${inst.prefix_chip ? `<span class="resp-chip">${esc(inst.prefix_chip)}</span>` : ""}
          ${frames.map((f, i) => `
            <button id="frame-tok-${part}-${i}" class="resp-chip ${i === idx ? "active" : ""}" data-act="instStep:${part}:${i}">
              ${esc(f.token)}
            </button>
          `).join("")}
        </div>
        <div class="state-card">
          <span class="state-headline">${esc(cur.headline)}</span>
          <p class="state-desc">${formatInlineCode(cur.description)}</p>
        </div>
      </div>
    `;
  }

  if (inst.kind === "gate_pipeline") {
    const presets = inst.presets || [];
    const idx = Math.min(presets.length - 1, Math.max(0, ist.step || 0));
    const cur = presets[idx] || presets[0];
    if (!cur) return "";
    return `
      <div class="instrument" id="inst-part-${part}">
        <div class="chip-row" role="group" aria-label="预设输入场景">
          ${presets.map((p, i) => `
            <button id="gate-preset-${part}-${i}" class="chip-btn ${i === idx ? "active" : ""}" data-act="instStep:${part}:${i}">
              ${esc(p.label)}
            </button>
          `).join("")}
        </div>

        <div class="cmd-specimen" style="margin-bottom:16px">
          <div class="cmd-code">
            <span class="cmd-prompt">$</span>
            <span>${esc(cur.command)}</span>
          </div>
          <span class="cmd-context">${esc(cur.context)}</span>
        </div>

        <div class="gate-track">
          ${(cur.gates || []).map(g => `
            <div class="gate-node ${g.status === "pass" ? "pass" : g.status === "halt" ? "halt" : ""}">
              <small>${esc(g.step)}</small>
              <strong>${esc(g.title)}</strong>
              <span>${esc(g.detail)}</span>
            </div>
          `).join("")}
        </div>

        <div class="state-card">
          <div class="kv-table">
            <div class="kv-line">
              <span class="kv-k">执行结果 / 返回响应</span>
              <span class="kv-v ${cur.reply_ok ? "ok" : "err"}">${esc(cur.reply_wire)}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (inst.kind === "state_mutation") {
    const modes = inst.modes || [];
    const modeIdx = Math.min(modes.length - 1, Math.max(0, ist.step || 0));
    const togA = ist.toggleA !== undefined ? Boolean(ist.toggleA) : true;
    const togB = Boolean(ist.toggleB);
    const hasB = Boolean(inst.toggle_b_label);
    const matched = (inst.cases || []).find(
      c => c.mode_index === modeIdx && Boolean(c.toggle_a) === togA && (!hasB || Boolean(c.toggle_b) === togB)
    ) || (inst.cases || []).find(c => c.mode_index === modeIdx) || (inst.cases || [])[0];

    return `
      <div class="instrument" id="inst-part-${part}">
        <div class="seg-group" role="group">
          ${modes.map((m, i) => `
            <button id="mut-mode-${part}-${i}" class="${i === modeIdx ? "active" : ""}" data-act="instStep:${part}:${i}">${esc(m)}</button>
          `).join("")}
        </div>

        <div class="chip-row">
          <button id="mut-toga-${part}" class="chip-btn ${togA ? "active" : ""}" data-act="instToggleA:${part}">
            ${esc(togA ? inst.toggle_a_on : inst.toggle_a_off)}
          </button>
          ${hasB ? `
            <button id="mut-togb-${part}" class="chip-btn ${togB ? "active" : ""}" data-act="instToggleB:${part}">
              ${togB ? "✓ " : "+ "}${esc(inst.toggle_b_label)}
            </button>
          ` : ""}
        </div>

        ${matched ? `
          <div class="cmd-specimen" style="margin-bottom:16px">
            <div class="cmd-code">
              <span class="cmd-prompt">$</span>
              <span>${esc(matched.command)}</span>
            </div>
          </div>
          <div class="state-card">
            <div class="kv-table">
              ${(matched.rows || []).map(r => `
                <div class="kv-line">
                  <span class="kv-k">${esc(r.key)}</span>
                  <span class="kv-v ${r.tone === "ok" ? "ok" : r.tone === "err" ? "err" : ""}">${esc(r.value)}</span>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }

  if (inst.kind === "complexity_window" && inst.variant) {
    const v = inst.variant;
    if (v.subkind === "scale_compare") {
      const schemes = v.schemes || [];
      const idx = Math.min(schemes.length - 1, Math.max(0, ist.step !== undefined ? ist.step : schemes.length - 1));
      const scaleN = ist.scale || v.default_n || 240;
      const cur = schemes[idx] || schemes[0];
      const curProbes = evalProbeFormula(cur.formula, scaleN);

      return `
        <div class="instrument" id="inst-part-${part}">
          <div class="range-row">
            <label for="scaleSlider-${part}">${esc(v.unit_label)} <code>N = ${scaleN}</code></label>
            <code style="font-size:0.82rem;color:var(--accent)">预计开销 ~${curProbes} 步</code>
          </div>
          <input id="scaleSlider-${part}" data-scale-part="${part}" type="range" min="${v.min_n}" max="${v.max_n}" step="${v.step_n}" value="${scaleN}" />

          <div class="scheme-list" role="group">
            ${schemes.map((s, i) => {
              const p = evalProbeFormula(s.formula, scaleN);
              return `
                <button id="scheme-${part}-${i}" class="scheme-item ${i === idx ? "active" : ""}" data-act="instStep:${part}:${i}">
                  <span style="font-weight:600;font-size:0.9rem">${esc(s.name)}</span>
                  <code style="font-size:0.8rem;color:var(--text-tertiary)">${esc(s.big_o)} · ~${p} 步</code>
                </button>
              `;
            }).join("")}
          </div>

          <div class="state-card">
            <p class="state-desc">${formatInlineCode(cur.note)}</p>
          </div>
        </div>
      `;
    }

    if (v.subkind === "byte_window") {
      const phases = v.phases || [];
      const idx = Math.min(phases.length - 1, Math.max(0, ist.step || 0));
      const cur = phases[idx] || { tab: "", sent_count: 0, headline: "", description: "" };
      return `
        <div class="instrument" id="inst-part-${part}">
          <div class="seg-group" role="group">
            ${phases.map((p, i) => `
              <button id="bw-step-${part}-${i}" class="${i === idx ? "active" : ""}" data-act="instStep:${part}:${i}">${esc(p.tab)}</button>
            `).join("")}
          </div>
          <div class="byte-cells">
            ${(v.cells || []).map((cell, cIdx) => `
              <span class="byte-cell ${cIdx < cur.sent_count ? "sent" : "pending"}">${esc(cell)}</span>
            `).join("")}
          </div>
          <div class="state-card">
            <span class="state-headline">${esc(cur.headline)}</span>
            <p class="state-desc">${formatInlineCode(cur.description)}</p>
          </div>
        </div>
      `;
    }
  }

  return "";
}
