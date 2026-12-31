/* Minimalist Embedded Interactive Instruments for Parts 1..7
 * Designed for single-focus clarity on both mobile (390px) and desktop.
 */

const ARITY_PRESETS = [
  { label: "SET name", cmd: "SET name" },
  { label: "SET name Alice", cmd: "SET name Alice" },
  { label: "SET name Alice EX", cmd: "SET name Alice EX" },
  { label: "SET name Alice NX", cmd: "SET name Alice NX" }
];

function tokenizeCli(raw) {
  const tokens = [];
  const re = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|(\S+)/g;
  let m;
  while ((m = re.exec(raw || "")) !== null) {
    tokens.push((m[1] ?? m[2] ?? m[3]).replace(/\\"/g, '"'));
  }
  return tokens;
}

function renderArityInstrument() {
  const currentCmd = state.arityCmd || "SET name";
  const argv = tokenizeCli(currentCmd);
  const argc = argv.length;

  // Evaluate 3 gates for SET (arity = -3)
  const gate1Pass = argc >= 3;
  let gate2Pass = false;
  let gate2Note = "等待数量校验";
  let gate3Pass = false;
  let gate3Note = "未触达";
  let reply = "-ERR wrong number of arguments for 'set' command";

  if (gate1Pass) {
    let syntaxOk = true;
    const flags = [];
    for (let i = 3; i < argc; i++) {
      const opt = argv[i].toUpperCase();
      const next = i + 1 < argc ? argv[i + 1] : null;
      if (opt === "NX" || opt === "XX" || opt === "KEEPTTL" || opt === "GET") {
        flags.push(opt);
      } else if ((opt === "EX" || opt === "PX") && next && /^\d+$/.test(next)) {
        flags.push(`${opt} ${next}`);
        i++;
      } else {
        syntaxOk = false;
        break;
      }
    }
    gate2Pass = syntaxOk;
    if (!syntaxOk) {
      gate2Note = "EX 缺少秒数或选项非法";
      reply = "-ERR syntax error";
    } else {
      gate2Note = flags.length ? `合法选项 (${flags.join(", ")})` : "无附加选项 · 直接放行";
      gate3Pass = true;
      gate3Note = `写入 ${argv[1]} = "${argv[2]}"`;
      reply = "+OK";
    }
  }

  return `
    <div class="instrument" id="inst-part-5">
      <div class="chip-row" role="group" aria-label="预设命令测试">
        ${ARITY_PRESETS.map((p, idx) => `
          <button id="arity-preset-${idx}" class="chip-btn ${currentCmd === p.cmd ? "active" : ""}" data-act="arityCmd:${esc(p.cmd)}">
            ${esc(p.label)}
          </button>
        `).join("")}
      </div>

      <div class="cmd-specimen" style="margin-bottom:16px">
        <div class="cmd-code">
          <span class="cmd-prompt">$</span>
          <span>${esc(currentCmd)}</span>
        </div>
        <span class="cmd-context">argc = ${argc} · SET arity = -3</span>
      </div>

      <div class="gate-track">
        <div class="gate-node ${gate1Pass ? "pass" : "halt"}">
          <small>01 · commandCheckArity</small>
          <strong>${gate1Pass ? "通过数量关" : "前置拦截"}</strong>
          <span>${gate1Pass ? `${argc} ≥ 3 满足下限` : `argc=${argc} < 3，未进 setCommand`}</span>
        </div>
        <div class="gate-node ${!gate1Pass ? "" : gate2Pass ? "pass" : "halt"}">
          <small>02 · 选项语法解析</small>
          <strong>${!gate1Pass ? "未执行" : gate2Pass ? "语法合法" : "语法报错"}</strong>
          <span>${esc(gate2Note)}</span>
        </div>
        <div class="gate-node ${gate3Pass ? "pass" : ""}">
          <small>03 · setKey 落库</small>
          <strong>${gate3Pass ? "完成写入" : "未写入"}</strong>
          <span>${esc(gate3Note)}</span>
        </div>
      </div>

      <div class="state-card">
        <div class="kv-table">
          <div class="kv-line">
            <span class="kv-k">客户端收到响应</span>
            <span class="kv-v ${gate3Pass ? "ok" : "err"}">${esc(reply)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderDesignInstrument() {
  const cmdScale = state.designScale || 240;
  const idx = state.designChoice ?? 2;
  const schemes = [
    {
      name: "顺序遍历命令数组",
      bigO: "O(N)",
      probes: Math.ceil(cmdScale / 2),
      note: `每次请求平均比较约 ${Math.ceil(cmdScale / 2)} 次字符串，浪费单线程 CPU。`
    },
    {
      name: "有序表二分查找",
      bigO: "O(log N)",
      probes: Math.ceil(Math.log2(cmdScale)),
      note: `约 ${Math.ceil(Math.log2(cmdScale))} 次字典序比较，稳定但存在多余跳转开销。`
    },
    {
      name: "SipHash 哈希字典（Redis 选型）",
      bigO: "O(1)",
      probes: 1,
      note: "一次大小写无关哈希直达桶位，获取 proc 函数指针与 arity 元数据。"
    }
  ];
  const cur = schemes[idx];

  return `
    <div class="instrument" id="inst-part-4">
      <div class="range-row">
        <label for="scaleSlider">注册命令总数 <code>N = ${cmdScale}</code></label>
        <code style="font-size:0.82rem;color:var(--accent)">预计探测 ~${cur.probes} 次</code>
      </div>
      <input id="scaleSlider" type="range" min="40" max="440" step="40" value="${cmdScale}" />

      <div class="scheme-list" role="group" aria-label="命令分发结构对比">
        ${schemes.map((s, i) => `
          <button id="scheme-opt-${i}" class="scheme-item ${i === idx ? "active" : ""}" data-act="designPick:${i}">
            <span style="font-weight:600;font-size:0.9rem">${esc(s.name)}</span>
            <code style="font-size:0.8rem;color:var(--text-tertiary)">${esc(s.bigO)} · ~${s.probes} 步</code>
          </button>
        `).join("")}
      </div>

      <div class="state-card">
        <p class="state-desc">${esc(cur.note)}</p>
      </div>
    </div>
  `;
}

function renderNxInstrument() {
  const mode = state.lessonExp[6] || 0; // 0: SET, 1: NX, 2: XX
  const exists = state.nxKeyExists ?? true;
  const keepTtl = !!state.nxKeepTtl;
  const willWrite = mode === 0 || (mode === 1 && !exists) || (mode === 2 && exists);
  const afterVal = willWrite ? '"Alice"' : (exists ? '"Bob"（保留旧值）' : "NULL（未创建）");
  const afterTtl = willWrite
    ? (keepTtl && exists ? "保留 90s (KEEPTTL)" : "无（未传 KEEPTTL 会清除旧 TTL）")
    : (exists ? "保留原 90s" : "无");

  return `
    <div class="instrument" id="inst-part-6">
      <div class="seg-group" role="group" aria-label="写入模式">
        ${["普通 SET", "SET ... NX", "SET ... XX"].map((t, i) => `
          <button id="nx-mode-${i}" class="${i === mode ? "active" : ""}" data-act="lessonExp:6:${i}">${t}</button>
        `).join("")}
      </div>

      <div class="chip-row">
        <button id="toggle-nx-exists" class="chip-btn ${exists ? "active" : ""}" data-act="toggleNxExists">
          前置：${exists ? '已有 name = "Bob" (TTL 90s)' : "键 name 不存在"}
        </button>
        <button id="toggle-nx-ttl" class="chip-btn ${keepTtl ? "active" : ""}" data-act="toggleNxKeepTtl">
          ${keepTtl ? "✓ KEEPTTL" : "+ KEEPTTL"}
        </button>
      </div>

      <div class="cmd-specimen" style="margin-bottom:16px">
        <div class="cmd-code">
          <span class="cmd-prompt">$</span>
          <span>SET name Alice${mode === 1 ? " NX" : mode === 2 ? " XX" : ""}${keepTtl ? " KEEPTTL" : ""}</span>
        </div>
      </div>

      <div class="state-card">
        <div class="kv-table">
          <div class="kv-line">
            <span class="kv-k">门禁判定</span>
            <span class="kv-v ${willWrite ? "ok" : "err"}">${willWrite ? "放行 → 调用 setKey" : "拦截 → 返回 nil ($-1)"}</span>
          </div>
          <div class="kv-line">
            <span class="kv-k">执行后 db[0]["name"]</span>
            <span class="kv-v">${esc(afterVal)}</span>
          </div>
          <div class="kv-line">
            <span class="kv-k">执行后过期时间</span>
            <span class="kv-v">${esc(afterTtl)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderBufferInstrument() {
  const step = state.lessonExp[7] || 0;
  const bytes = ["+", "O", "K", "\\r", "\\n"];
  const sentCount = step === 0 ? 0 : step === 1 ? 5 : 2;
  const headlines = [
    "c->buf 写入 5 字节 · sentlen = 0（尚未发往网卡）",
    "内核窗口充裕 · 一次写出 5/5 字节",
    "窗口受限仅发出 2 字节 · c->sentlen = 2 等待下次续传"
  ];
  const descs = [
    "setKey 落库后，addReply 仅把 \"+OK\\r\\n\" 放入客户端输出缓冲区并加入待写队列，内存修改与网络系统调用解耦。",
    "事件循环调用 connWrite 一次性刷出全部 5 字节，客户端收到 OK。",
    "只写出 \"+O\" 时绝不会回滚或重跑写命令，仅推进游标 sentlen = 2，下次 socket 可写时从第 3 字节 \"K\" 继续发送。"
  ];

  return `
    <div class="instrument" id="inst-part-7">
      <div class="seg-group" role="group" aria-label="写出阶段">
        ${["1. 入输出缓冲", "2. 一次写完", "3. 半包续传 (2/5)"].map((t, i) => `
          <button id="buf-step-${i}" class="${i === step ? "active" : ""}" data-act="lessonExp:7:${i}">${t}</button>
        `).join("")}
      </div>

      <div class="byte-cells" aria-label="c->buf 5字节状态">
        ${bytes.map((b, idx) => `
          <span class="byte-cell ${idx < sentCount ? "sent" : "pending"}">${b}</span>
        `).join("")}
      </div>

      <div class="state-card">
        <span class="state-headline">${esc(headlines[step])}</span>
        <p class="state-desc">${esc(descs[step])}</p>
      </div>
    </div>
  `;
}

function renderLessonExperiment(part) {
  if (part === 4) return renderDesignInstrument();
  if (part === 5) return renderArityInstrument();
  if (part === 6) return renderNxInstrument();
  if (part === 7) return renderBufferInstrument();

  const step = state.lessonExp[part] || 0;

  if (part === 2) {
    const frames = [
      { tok: "$3  SET", head: 'c->argv[0] = "SET"  (argc = 1)', desc: "*3 声明共 3 个元素；首项 $3 精确读取 3 字节作为命令名，注意命令名自身占 argv[0]。" },
      { tok: "$4  name", head: 'c->argv[1] = "name"  (argc = 2)', desc: "第二项 $4 定长读取 4 字节写入 argv[1]。" },
      { tok: "$10  Alice Chen", head: 'c->argv[2] = "Alice Chen"  (argc = 3)', desc: "$10 指示解析器直接截取 10 字节——中间的空格只是第 6 个普通字节，绝不会拆成两个参数。" }
    ];
    return `
      <div class="instrument" id="inst-part-2">
        <div class="resp-bar" role="group" aria-label="点击查看各 RESP 帧切片">
          <span class="resp-chip">*3</span>
          ${frames.map((f, i) => `
            <button id="resp-tok-${i}" class="resp-chip ${i === step ? "active" : ""}" data-act="lessonExp:2:${i}">
              ${esc(f.tok)}
            </button>
          `).join("")}
        </div>
        <div class="state-card">
          <span class="state-headline">${esc(frames[step].head)}</span>
          <p class="state-desc">${esc(frames[step].desc)}</p>
        </div>
      </div>
    `;
  }

  const timelineLabs = {
    1: {
      tabs: ["1. 握手完成", "2. 半包到达", "3. 补齐完整帧"],
      heads: [
        "connSetReadHandler 注册回调 · 0 CPU 阻塞等待",
        'c->querybuf = "*3\\r\\n$3\\r\\nSET\\r\\n$4\\r\\nna"',
        'c->querybuf 追加 "me\\r\\n$5\\r\\nAlice\\r\\n"'
      ],
      descs: [
        "createClient 分配独立 client 结构体并挂载到 conn->private_data，主线程立刻返回服务其他连接。",
        "内核通知可读后，字节读入该连接专属的 querybuf；数据未齐时直接退出，不阻塞主线程。",
        "后续字节继续追加到同一连接的 querybuf 末尾，凑齐完整请求后才触发解析执行。"
      ]
    },
    3: {
      tabs: ["A 半包 · B 已就绪", "A 后半包到达", "某命令同步耗时 200ms"],
      heads: [
        "A 保留半包现场 · 主线程立即执行 B 的 GET",
        "epoll 再次唤醒 A · 无缝续接 querybuf",
        "单线程 CPU 被占满 · 其余就绪连接排队等待"
      ],
      descs: [
        "连接 A 等待远端网卡发包时不占用主线程任何时间，已收齐请求的连接 B 被立即执行。",
        "A 的剩余字节到达后再次触发可读事件，从上次消费游标处无缝拼齐执行。",
        "多路复用解决的是『网络等待不阻塞别人』；一旦某条命令同步占用 CPU 过久，后续请求仍会排队。"
      ]
    }
  }[part];

  return `
    <div class="instrument" id="inst-part-${part}">
      <div class="seg-group" role="group">
        ${timelineLabs.tabs.map((t, i) => `
          <button id="tl-step-${part}-${i}" class="${i === step ? "active" : ""}" data-act="lessonExp:${part}:${i}">${esc(t)}</button>
        `).join("")}
      </div>
      <div class="state-card">
        <span class="state-headline">${esc(timelineLabs.heads[step])}</span>
        <p class="state-desc">${esc(timelineLabs.descs[step])}</p>
      </div>
    </div>
  `;
}
