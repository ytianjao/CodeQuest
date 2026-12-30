/* Deterministic Mechanism Simulators & Live Redis 7.2.4 Pipeline / Memory Pulse Engine
 * Zero runtime LLM dependency: 100% deterministic C-model simulation with explicit boundary labels.
 */

const CMD_TABLE_META = {
  SET: { arity: -3, proc: "setCommand", flags: "CMD_WRITE | CMD_DENYOOM", file: "t_string.c" },
  GET: { arity: 2, proc: "getCommand", flags: "CMD_READONLY | CMD_FAST", file: "t_string.c" },
  DEL: { arity: -2, proc: "delCommand", flags: "CMD_WRITE", file: "db.c" },
  MSET: { arity: -3, proc: "msetCommand", flags: "CMD_WRITE | CMD_DENYOOM", file: "t_string.c" },
  PING: { arity: -1, proc: "pingCommand", flags: "CMD_FAST", file: "server.c" }
};

/* Quoted-string aware Redis CLI tokenizer */
function tokenizeCommand(raw) {
  const tokens = [];
  const re = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|(\S+)/g;
  let m;
  while ((m = re.exec(raw || "")) !== null) {
    tokens.push((m[1] ?? m[2] ?? m[3]).replace(/\\"/g, '"'));
  }
  return tokens;
}

function byteLen(str) {
  return new TextEncoder().encode(String(str)).length;
}

/* Deterministic Redis 7.2.4 Request Pipeline Evaluator */
function evaluateRedisPipeline(rawCmd, dbState, envFlags) {
  const argv = tokenizeCommand(rawCmd);
  if (!argv.length) argv.push("SET", "name", "Alice");
  const argc = argv.length;
  const cmdName = argv[0].toUpperCase();
  const meta = CMD_TABLE_META[cmdName] || null;
  const respTokens = [`*${argc}`, ...argv.map(a => `$${byteLen(a)} ${a}`)];
  const rawWire = `*${argc}\\r\\n` + argv.map(a => `$${byteLen(a)}\\r\\n${a}\\r\\n`).join("");

  let interceptAt = -1; // 0..5 index if early exit
  let interceptReason = "";
  let replyWire = "+OK\\r\\n";
  let dbMutation = "无变更";
  let nextDb = JSON.parse(JSON.stringify(dbState));
  let parsedFlags = "OBJ_NO_FLAGS";
  let ttlNote = "无过期时间";

  // Step 2 (index 2): processCommand checks existence, arity, ACL, MULTI
  if (!meta) {
    interceptAt = 2;
    interceptReason = `commandCheckExistence 拦截：未知命令 '${argv[0]}'，server.commands 查表返回 NULL`;
    replyWire = `-ERR unknown command '${argv[0]}'\\r\\n`;
  } else {
    const arityOk = meta.arity > 0 ? argc === meta.arity : argc >= -meta.arity;
    if (!arityOk) {
      interceptAt = 2;
      interceptReason = `commandCheckArity 拦截：${cmdName} 的 arity=${meta.arity}，当前 argc=${argc} 不满足契约，未进入 ${meta.proc}`;
      replyWire = `-ERR wrong number of arguments for '${cmdName.toLowerCase()}' command\\r\\n`;
    } else if (envFlags.aclDeny) {
      interceptAt = 2;
      interceptReason = `暗流触发 · ACLCheckAllPerm 拦截：当前用户无 '${cmdName}' 或目标键权限`;
      replyWire = `-NOPERM this user has no permissions to run the '${cmdName.toLowerCase()}' command\\r\\n`;
    } else if (envFlags.multiMode) {
      interceptAt = 2;
      interceptReason = `暗流触发 · CLIENT_MULTI 事务排队：queueMultiCommand 将命令入队，跳过立即 call()`;
      replyWire = `+QUEUED\\r\\n`;
    }
  }

  // Step 4 (index 4): Command handler option parsing & NX/XX condition gate
  if (interceptAt === -1 && meta) {
    if (cmdName === "SET") {
      const key = argv[1];
      const val = argv[2];
      let nx = false, xx = false, ex = null, px = null, keepttl = false, getOpt = false;
      let syntaxErr = false;
      const flagList = [];

      for (let j = 3; j < argc; j++) {
        const opt = argv[j].toUpperCase();
        const next = j + 1 < argc ? argv[j + 1] : null;
        if (opt === "NX" && !xx) { nx = true; flagList.push("OBJ_SET_NX"); }
        else if (opt === "XX" && !nx) { xx = true; flagList.push("OBJ_SET_XX"); }
        else if (opt === "KEEPTTL" && ex === null && px === null) { keepttl = true; flagList.push("OBJ_KEEPTTL"); }
        else if (opt === "GET") { getOpt = true; flagList.push("OBJ_SET_GET"); }
        else if (opt === "EX" && !keepttl && px === null && next && /^\d+$/.test(next) && +next > 0) {
          ex = +next; flagList.push(`OBJ_EX(${ex}s)`); j++;
        } else if (opt === "PX" && !keepttl && ex === null && next && /^\d+$/.test(next) && +next > 0) {
          px = +next; flagList.push(`OBJ_PX(${px}ms)`); j++;
        } else {
          syntaxErr = true;
          break;
        }
      }
      parsedFlags = flagList.length ? flagList.join(" | ") : "OBJ_NO_FLAGS";

      if (syntaxErr) {
        interceptAt = 4;
        interceptReason = `parseExtendedStringArgumentsOrReply 拦截：虽然 argc=${argc} 通过了数量关，但扩展选项缺失参数或互斥冲突`;
        replyWire = `-ERR syntax error\\r\\n`;
      } else {
        const existing = nextDb[key];
        const found = !!existing;
        if ((nx && found) || (xx && !found)) {
          interceptAt = 4;
          interceptReason = `setGenericCommand 条件门禁早退：${nx ? "NX 遇到已存在的键" : "XX 遇到不存在的键"} (${key})，不调用 setKey`;
          replyWire = getOpt && found ? `$${byteLen(existing.val)}\\r\\n${existing.val}\\r\\n` : `$-1\\r\\n (nil)`;
        } else {
          const prevVal = found ? existing.val : null;
          const prevTtl = found ? existing.ttl : null;
          const finalTtl = ex ? `${ex}s` : px ? `${px}ms` : (keepttl && prevTtl ? prevTtl : null);
          nextDb[key] = { val, ttl: finalTtl };
          ttlNote = finalTtl ? `expires[${key}] = ${finalTtl}` : (prevTtl && !keepttl ? `removeExpire 抹除原 TTL (${prevTtl})` : "永不过期");
          dbMutation = found ? `更新 ${key}: "${prevVal}" → "${val}"` : `新增键 ${key} = "${val}"`;
          replyWire = getOpt ? (prevVal !== null ? `$${byteLen(prevVal)}\\r\\n${prevVal}\\r\\n` : `$-1\\r\\n (nil)`) : `+OK\\r\\n`;
        }
      }
    } else if (cmdName === "GET") {
      const key = argv[1];
      const existing = nextDb[key];
      replyWire = existing ? `$${byteLen(existing.val)}\\r\\n${existing.val}\\r\\n` : `$-1\\r\\n (nil)`;
      dbMutation = `只读查询 db->dict["${key}"] -> ${existing ? '"' + existing.val + '"' : "NULL"}`;
    } else if (cmdName === "DEL") {
      let deleted = 0;
      for (let j = 1; j < argc; j++) {
        if (nextDb[argv[j]]) { delete nextDb[argv[j]]; deleted++; }
      }
      replyWire = `:${deleted}\\r\\n`;
      dbMutation = `物理移除 ${deleted} 个键`;
    } else if (cmdName === "MSET") {
      if ((argc - 1) % 2 !== 0) {
        interceptAt = 4;
        interceptReason = `msetGenericCommand 拦截：键值必须成对出现，当前 argc=${argc} 为偶数无法配对`;
        replyWire = `-ERR wrong number of arguments for 'mset'\\r\\n`;
      } else {
        const pairs = [];
        for (let j = 1; j < argc; j += 2) {
          nextDb[argv[j]] = { val: argv[j + 1], ttl: null };
          pairs.push(`${argv[j]}="${argv[j + 1]}"`);
        }
        dbMutation = `批量写入 ${pairs.join(", ")}`;
        replyWire = `+OK\\r\\n`;
      }
    } else if (cmdName === "PING") {
      if (argc > 2) {
        interceptAt = 4;
        interceptReason = `pingCommand 拦截：PING 最多接受 1 个可选消息参数，当前 argc=${argc}`;
        replyWire = `-ERR wrong number of arguments for 'ping' command\\r\\n`;
      } else {
        replyWire = argc === 2 ? `$${byteLen(argv[1])}\\r\\n${argv[1]}\\r\\n` : `+PONG\\r\\n`;
        dbMutation = "无状态探活";
      }
    }
  }

  const stages = [
    {
      func: "readQueryFromClient",
      file: "networking.c:2669",
      src: "read",
      summary: `非阻塞 connRead 读取 ${byteLen(rawWire)} 字节追加至专属 c->querybuf。`
    },
    {
      func: "processMultibulkBuffer",
      file: "networking.c:2398",
      src: "argv",
      summary: `按 RESP 长度前缀切出 c->argc = ${argc} 项 robj 参数，空格安全保留。`
    },
    {
      func: "processCommand",
      file: "server.c:3865",
      src: envFlags.aclDeny ? "acl" : "process",
      summary: meta
        ? `查出 ${cmdName} (arity=${meta.arity})，依次执行存在性、数量、ACL 与事务状态核验。`
        : `查询 server.commands 未命中 '${argv[0]}'，触发前置拒绝。`
    },
    {
      func: "call",
      file: "server.c:3516",
      src: "call",
      summary: `开启单调时钟计时，通过函数指针 c->cmd->proc(c) 分发至 ${meta ? meta.proc : "—"}。`
    },
    {
      func: meta ? meta.proc : "commandHandler",
      file: meta ? `${meta.file}` : "t_string.c",
      src: cmdName === "SET" ? "handler" : "generic",
      summary: cmdName === "SET"
        ? `解析扩展标志 (${parsedFlags}) 并核验 NX/XX 存在性门禁。`
        : `执行 ${cmdName} 核心命令逻辑并准备响应对象。`
    },
    {
      func: cmdName === "SET" ? "setKey → addReply → connWrite" : "addReply → connWrite",
      file: "db.c:305 / networking.c:1915",
      src: envFlags.partialWrite ? "send" : "write",
      summary: envFlags.partialWrite
        ? `输出缓冲排队 ${replyWire}，模拟内核窗口受限仅写出前 2 字节 (c->sentlen=2)，待下次可写续传。`
        : `完成数据层操作 (${dbMutation})，将 ${replyWire} 排入 c->buf 并刷出连接。`
    }
  ];

  return {
    argv,
    argc,
    cmdName,
    meta,
    respTokens,
    rawWire,
    interceptAt,
    interceptReason,
    replyWire,
    dbMutation,
    ttlNote,
    parsedFlags,
    nextDb,
    stages
  };
}

/* Render Lab 0: Full-Pipeline Live Command & Memory Pulse Workbench */
function renderPulseWorkbench() {
  const lab = state.pulseLab;
  const sim = evaluateRedisPipeline(lab.cmdInput, lab.db, lab.flags);
  const maxReachable = sim.interceptAt >= 0 ? sim.interceptAt : 5;
  const step = Math.min(lab.step, 5);
  const effectiveStep = Math.min(step, maxReachable);

  const presets = [
    ["标准写入", 'SET user:42 "Alice Chen"'],
    ["数量不足拦截", "SET user:42"],
    ["选项缺秒数拦截", "SET user:42 Alice EX"],
    ["NX 撞已存在键", "SET user:42 NewAlice NX"],
    ["带 EX 写入新键", "SET lock:order 9981 NX EX 60"],
    ["读取验证", "GET user:42"]
  ];

  const dbEntries = Object.entries(step >= 5 && sim.interceptAt === -1 ? sim.nextDb : lab.db);
  const replyReady = step >= maxReachable;
  const sentBytes = lab.flags.partialWrite && replyReady ? "2 / " + byteLen(sim.replyWire) + " bytes (待 AE_WRITABLE 续传)" : (replyReady ? "全部刷出" : "0 (尚未入队)");

  return `
    <div class="cmd-bar">
      <div class="cmd-input-wrap">
        <span style="color:var(--mint);font-weight:700">${icon("terminal", 18)}</span>
        <input id="liveCmdInput" type="text" value="${esc(lab.cmdInput)}" aria-label="输入任意 Redis 命令进行全链路推演" placeholder='试试输入 SET user:42 "Alice Chen" NX EX 60 或 SET broken' />
      </div>
      <button class="secondary" data-act="pulseAuto">${icon("play", 15)} ${lab.playing ? "暂停脉冲" : "播放脉冲"}</button>
      <button class="primary" data-act="pulseCommit" ${sim.interceptAt >= 0 && !lab.flags.multiMode ? "disabled" : ""} title="将本次命令产生的数据库变更真正写入下方模拟 db[0]">${icon("check", 16)} 执行并持久化至 db[0]</button>
    </div>

    <div class="preset-chips">
      <span class="smallcap" style="margin-right:4px">一键注入测试情境：</span>
      ${presets.map(([label, cmd]) => `<button class="chip" data-act="pulsePreset:${encodeURIComponent(cmd)}">${esc(label)} · ${esc(cmd)}</button>`).join("")}
    </div>

    <div class="actions" style="margin-bottom:14px">
      <span class="smallcap">注入暗流开关：</span>
      <button class="soft ${lab.flags.aclDeny ? "active-toggle" : ""}" style="${lab.flags.aclDeny ? "border-color:var(--amber);color:var(--amber)" : ""}" data-act="pulseFlag:aclDeny">
        ${icon("lock", 14)} 模拟 ACL 权限拒绝
      </button>
      <button class="soft ${lab.flags.multiMode ? "active-toggle" : ""}" style="${lab.flags.multiMode ? "border-color:var(--amber);color:var(--amber)" : ""}" data-act="pulseFlag:multiMode">
        ${icon("layers", 14)} 模拟 MULTI 事务入队中
      </button>
      <button class="soft ${lab.flags.partialWrite ? "active-toggle" : ""}" style="${lab.flags.partialWrite ? "border-color:var(--sky);color:var(--sky)" : ""}" data-act="pulseFlag:partialWrite">
        ${icon("clock", 14)} 模拟 Socket 半包写出 (sentlen)
      </button>
      <button class="link" data-act="pulseResetDb" style="margin-left:auto">${icon("redo", 14)} 重置模拟 db[0]</button>
    </div>

    <div class="resp-stream" aria-label="RESP2 协议字节切片流">
      <span class="badge sky mono">RESP2 Wire</span>
      ${sim.respTokens.map((t, idx) => `<span class="resp-tok ${step >= 1 ? "active" : ""}">${esc(t)}</span>`).join("")}
      <span style="margin-left:auto;color:var(--dim);font-size:0.76rem">argc = <b style="color:var(--mint)">${sim.argc}</b></span>
    </div>

    ${sim.interceptAt >= 0 && step >= sim.interceptAt ? `
      <div class="feedback danger" style="margin:10px 0 14px">
        ${icon("warning", 20)}
        <div>
          <strong>已在第 ${sim.interceptAt + 1} 站被提前拦截（下游函数未执行）</strong>
          <p>${esc(sim.interceptReason)}</p>
        </div>
      </div>
    ` : ""}

    <div class="pulse-grid">
      <div class="stage-pipe" role="list" aria-label="Redis 6 阶段执行流水线">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <span class="smallcap">执行时间轴游标：第 <b style="color:var(--mint)">${effectiveStep + 1}</b> / 6 站</span>
          <div class="actions" style="gap:6px">
            <button class="soft" data-act="pulseStep:${Math.max(0, effectiveStep - 1)}" ${effectiveStep === 0 ? "disabled" : ""}>上一步</button>
            <button class="soft" data-act="pulseStep:${Math.min(maxReachable, effectiveStep + 1)}" ${effectiveStep >= maxReachable ? "disabled" : ""}>下一步</button>
          </div>
        </div>
        ${sim.stages.map((st, idx) => {
          const isSkipped = sim.interceptAt >= 0 && idx > sim.interceptAt;
          const isIntercept = sim.interceptAt === idx && step >= idx;
          const isActive = !isSkipped && effectiveStep === idx;
          const isDone = !isSkipped && effectiveStep > idx;
          const cls = isIntercept ? "intercept-pipe" : isActive ? "active-pipe" : isDone ? "done-pipe" : isSkipped ? "skipped-pipe" : "";
          return `
            <button class="pipe-row ${cls}" data-act="${isSkipped ? `open:${st.src}` : `pulseStep:${idx}`}">
              <span class="node-dot" style="${isIntercept ? "background:var(--coral);border-color:var(--coral);color:#240e0a" : isDone || isActive ? "background:var(--mint);border-color:var(--mint);color:var(--mint-ink)" : ""}">
                ${isIntercept ? "!" : isDone ? "✓" : idx + 1}
              </span>
              <div style="flex:1;min-width:0">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
                  <code style="font-weight:650;font-size:0.88rem;color:var(--text)">${esc(st.func)}</code>
                  <small style="font:500 0.74rem var(--mono);color:var(--dim)">${esc(st.file)}</small>
                </div>
                ${(isActive || isIntercept) ? `<p style="font-size:0.83rem;color:var(--text-soft);margin-top:4px;line-height:1.55">${esc(st.summary)}</p>` : ""}
              </div>
            </button>
          `;
        }).join("")}
      </div>

      <div class="mem-cards">
        <div class="mem-card">
          <h4><span>struct client *c (连接与缓冲快照)</span><button class="link" style="font-size:0.75rem;min-height:24px" data-act="open:${sim.stages[effectiveStep].src}">${icon("code", 14)} 查看本站 C 源码</button></h4>
          <div class="kv-row"><span class="kv-key">c-&gt;querybuf</span><span class="kv-val ${effectiveStep === 0 ? "mutated" : ""}">${esc(sim.rawWire.slice(0, 44))}${sim.rawWire.length > 44 ? "…" : ""}</span></div>
          <div class="kv-row"><span class="kv-key">c-&gt;argc / argv</span><span class="kv-val ${effectiveStep === 1 ? "mutated" : ""}">${effectiveStep >= 1 ? `[${sim.argc}] ${sim.argv.map((a, i) => `${i}:"${a}"`).join(", ")}` : "0 (待解析)"}</span></div>
          <div class="kv-row"><span class="kv-key">c-&gt;cmd</span><span class="kv-val ${effectiveStep === 2 ? (sim.meta ? "mutated" : "rejected") : ""}">${effectiveStep >= 2 ? (sim.meta ? `${sim.meta.proc} (arity=${sim.meta.arity})` : "NULL (未知命令)") : "NULL"}</span></div>
          <div class="kv-row"><span class="kv-key">parsed flags</span><span class="kv-val ${effectiveStep === 4 ? "mutated" : ""}">${effectiveStep >= 4 && sim.cmdName === "SET" ? esc(sim.parsedFlags) : "—"}</span></div>
          <div class="kv-row"><span class="kv-key">c-&gt;buf (输出回复)</span><span class="kv-val ${replyReady ? (sim.interceptAt >= 0 ? "rejected" : "mutated") : ""}">${replyReady ? esc(sim.replyWire) : "(空 · 尚未排入输出缓冲)"}</span></div>
          <div class="kv-row"><span class="kv-key">c-&gt;sentlen (写出游标)</span><span class="kv-val">${esc(sentBytes)}</span></div>
        </div>

        <div class="mem-card">
          <h4><span>struct redisDb *db[0] (实时内存键值字典)</span><span class="badge mono">${dbEntries.length} keys</span></h4>
          ${dbEntries.length ? dbEntries.map(([k, obj]) => `
            <div class="kv-row">
              <span class="kv-key">key: <b style="color:var(--text)">${esc(k)}</b></span>
              <span class="kv-val ${effectiveStep === 5 && sim.argv[1] === k && sim.interceptAt === -1 ? "mutated" : ""}">"${esc(obj.val)}" ${obj.ttl ? `<span class="badge amber mono" style="padding:0 5px;font-size:0.7rem">TTL ${esc(obj.ttl)}</span>` : `<span style="color:var(--muted)">(永久)</span>`}</span>
            </div>
          `).join("") : `<p style="font-size:0.82rem;color:var(--muted);padding:6px 0">当前数据库为空。输入 SET 命令并点击「执行并持久化至 db[0]」！</p>`}
          <div style="margin-top:8px;padding-top:7px;border-top:1px solid var(--line);font-size:0.76rem;color:var(--dim)">
            本次落库影响：<b style="color:var(--text-soft)">${effectiveStep >= 5 && sim.interceptAt === -1 ? esc(sim.dbMutation + " · " + sim.ttlNote) : (sim.interceptAt >= 0 ? "已在前置关卡拦截，db[0] 零副作用" : "推进至第 6 站可见落库 Diff")}</b>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* Render Lab 1 / Part 5: Command Arity & Dual-Gate Simulator */
function renderAritySimulator() {
  const presets = { SET: -3, GET: 2, DEL: -2, MSET: -3 };
  const keys = Object.keys(presets);
  const cmd = state.arityLab.cmd || "SET";
  const limit = presets[cmd];
  const count = state.arityLab.count || 3;
  const exToggle = !!state.arityLab.trailingEx;
  const slotNames = [cmd, "key", cmd === "GET" || cmd === "DEL" ? "key2" : "value", exToggle ? "EX" : "arg3", "60", "NX"];

  const arityPass = limit > 0 ? count === limit : count >= -limit;
  const syntaxFail = arityPass && cmd === "SET" && exToggle && count === 4;

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <div class="segments" role="group" aria-label="切换测试命令">
        ${keys.map(k => `<button class="${k === cmd ? "selected" : ""}" data-act="arityCmd:${k}">${k}</button>`).join("")}
      </div>
      <div class="actions">
        ${cmd === "SET" ? `<button class="soft" style="${exToggle ? "border-color:var(--amber);color:var(--amber)" : ""}" data-act="arityToggleEx">${icon("idea", 14)} 注入陷阱：令第 4 项为孤立 EX</button>` : ""}
        <span class="badge mono mint">cmd-&gt;arity = ${limit}</span>
      </div>
    </div>

    <div class="arglist" aria-label="c->argv 参数槽位可视化">
      ${slotNames.map((item, i) => `
        <div class="arg ${i >= count ? "empty" : ""}" style="${syntaxFail && i === 3 ? "border-color:var(--amber);color:var(--amber);background:var(--amber-surface)" : ""}">
          <small>argv[${i}]</small>
          <code>${i >= count ? "—" : esc(item)}</code>
        </div>
      `).join("")}
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.9rem">
      <label for="argcRange">参数总数量 <code>c-&gt;argc = <b>${count}</b></code></label>
      <span class="smallcap">注意：argv[0] 命令名自身也计入 argc</span>
    </div>
    <div class="slider-wrap">
      <input id="argcRange" type="range" min="1" max="6" step="1" value="${count}" />
      <div class="slider-ticks">
        ${[1, 2, 3, 4, 5, 6].map(n => `<button class="${n === count ? "ticked" : ""}" data-act="arityCount:${n}">${n}</button>`).join("")}
      </div>
    </div>

    <div class="comparison ${arityPass ? "" : "fail"}">
      <span style="display:flex;align-items:center;gap:8px;font-weight:620">
        ${icon(arityPass ? "done" : "warning", 19)}
        第 1 关 (server.c · commandCheckArity)：${arityPass ? "通过基础数量校验" : "直接拦截，拒绝进入处理函数"}
      </span>
      <code style="font-weight:700">${count} ${limit > 0 ? (arityPass ? "==" : "!=") : (arityPass ? ">=" : "<")} ${Math.abs(limit)}</code>
      <span style="font-size:0.84rem">${cmd} 要求${limit > 0 ? "恰好" : "至少"} ${Math.abs(limit)} 项</span>
    </div>

    ${syntaxFail ? `
      <div class="feedback warn" style="margin-top:12px">
        ${icon("warning", 19)}
        <div>
          <strong>第 2 关拦截 (t_string.c · parseExtendedStringArgumentsOrReply)！</strong>
          <p>看！<code>argc = 4 >= 3</code> 顺利穿过了 <code>commandCheckArity</code>，但 <code>argv[3] = "EX"</code> 后面没有第 5 项提供秒数（<code>next == NULL</code>），在 <code>setCommand</code> 内部触发 <code>-ERR syntax error</code>！试着把滑块拖到 <b>5</b> 补齐秒数 <code>60</code>。</p>
        </div>
      </div>
    ` : ""}
  `;
}

/* Render Lab 2: Progressive Rehash Dual-Table Microscope */
function renderRehashSimulator() {
  const rh = state.rehashLab;
  const isRehashing = rh.rehashidx >= 0;
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
      <div class="actions">
        <button class="primary" data-act="rehashStep" ${!isRehashing ? "disabled" : ""}>${icon("play", 15)} 步进 dictRehash(d, 1)</button>
        <button class="secondary" data-act="rehashInsert">${icon("spark", 15)} + 写入新键 (顺带触发 1 步搬迁)</button>
        <button class="soft" data-act="rehashLookup">${icon("search", 15)} 模拟 dictFind 双表检索</button>
      </div>
      <div class="actions">
        <span class="badge ${isRehashing ? "amber" : "mint"} mono">rehashidx = ${rh.rehashidx} (${isRehashing ? "渐进搬迁进行中" : "空闲单表态"})</span>
        <button class="link" data-act="rehashReset">${icon("redo", 14)} 重置双表</button>
      </div>
    </div>

    ${rh.note ? `<div class="feedback neutral" style="margin:10px 0">${icon("info", 18)}<div><strong>操作观测</strong><p>${esc(rh.note)}</p></div></div>` : ""}

    <div class="ht-dual">
      <div class="ht-box">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="font:650 0.88rem var(--mono);color:var(--amber)">ht[0] · 旧哈希表 (${rh.ht0.length} 桶)</strong>
          <span class="smallcap">剩余键：${rh.ht0.flat().length}</span>
        </div>
        ${rh.ht0.map((bucket, idx) => `
          <div class="bucket-row ${rh.rehashidx === idx ? "cursor-row" : ""}">
            <span style="color:var(--dim);width:64px">[桶 ${idx}] ${rh.rehashidx === idx ? "←" : ""}</span>
            <div style="display:flex;flex-wrap:wrap;gap:5px">
              ${bucket.length ? bucket.map(k => `<span class="entry-pill">${esc(k)}</span>`).join("") : `<span style="color:var(--muted)">NULL (空桶)</span>`}
            </div>
          </div>
        `).join("")}
      </div>

      <div class="ht-box">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="font:650 0.88rem var(--mono);color:var(--mint)">ht[1] · 扩容新表 (${rh.ht1.length ? rh.ht1.length + " 桶" : "未分配"})</strong>
          <span class="smallcap">已承接键：${rh.ht1.flat().length}</span>
        </div>
        ${rh.ht1.length ? rh.ht1.map((bucket, idx) => `
          <div class="bucket-row">
            <span style="color:var(--dim);width:58px">[桶 ${idx}]</span>
            <div style="display:flex;flex-wrap:wrap;gap:5px">
              ${bucket.length ? bucket.map(k => `<span class="entry-pill">${esc(k)}</span>`).join("") : `<span style="color:var(--muted)">NULL</span>`}
            </div>
          </div>
        `).join("") : `<p style="color:var(--muted);font-size:0.84rem;padding:22px 0;text-align:center">搬迁全部完成后，原 ht[1] 已晋升为新的 ht[0]，ht[1] 置空待下次 2x 扩容。</p>`}
      </div>
    </div>
  `;
}

/* Render Lab 3 / Part 4: Command Dispatch Architecture Trade-off Sandbox */
function renderDesignSandbox() {
  const ds = state.designLab;
  const cmdScale = ds.scale || 240;
  const idx = ds.choice ?? 3;
  const schemes = [
    { name: "连续 if-else 分支链", bigO: "O(N)", probes: Math.ceil(cmdScale / 2), verdict: "新增或重命名命令必须硬改分发核心函数，平均需约 " + Math.ceil(cmdScale / 2) + " 次字符串比较，指令缓存局部性极差。" },
    { name: "集中元数据数组顺序扫描", bigO: "O(N)", probes: Math.ceil(cmdScale / 2), verdict: "虽然实现了元数据与分发逻辑解耦（表驱动），但在每条请求入口做百次 strcasecmp 依然浪费宝贵的单线程 CPU。" },
    { name: "红黑树 / 有序二分查找", bigO: "O(log N)", probes: Math.ceil(Math.log2(cmdScale)), verdict: `约需 ${Math.ceil(Math.log2(cmdScale))} 次字典序比较。稳定无退化，但命令分发根本不需要『按字母范围遍历命令』，多付出了树指针跳转开销。` },
    { name: "SipHash 命令字典 (Redis 实际选型)", bigO: "均摊 O(1)", probes: 1, verdict: "1 次大小写无关 SipHash 计算直达桶位，同时防范恶意 HashDoS 碰撞攻击，并天然支持子命令嵌套字典 subcommands_dict 与模块动态注册！" }
  ];
  const cur = schemes[idx];

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
      <label for="scaleSlider" style="font-size:0.9rem">假设系统注册命令总数：<code>N = <b>${cmdScale}</b> 条</code></label>
      <span class="badge sky mono">单次查找预计字符串比较次数：~${cur.probes} 次</span>
    </div>
    <div class="slider-wrap">
      <input id="scaleSlider" type="range" min="20" max="420" step="20" value="${cmdScale}" />
    </div>
    <div class="scheme">
      ${schemes.map((s, i) => `
        <button class="${i === idx ? "picked" : ""}" data-act="designPick:${i}">
          <div style="width:100%">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>${esc(s.name)}</strong>
              <code style="font-size:0.8rem">${esc(s.bigO)}</code>
            </div>
            <small style="color:var(--dim);display:block;margin-top:4px">平均探测 ~${s.probes} 步</small>
          </div>
        </button>
      `).join("")}
    </div>
    <div class="feedback ${idx === 3 ? "" : "neutral"}">
      ${icon(idx === 3 ? "verified" : "layers", 20)}
      <div>
        <strong>${esc(cur.name)} · 复杂度 ${esc(cur.bigO)}</strong>
        <p>${esc(cur.verdict)}</p>
      </div>
    </div>
  `;
}

/* Render Lab 4: Causal 4D Lens */
function renderCausalLens() {
  const lensNames = ["执行控制流", "数据结构变形", "开销与性能边界", "架构解耦设计"];
  const idx = state.lensIdx || 0;
  const matrix = [
    [
      ["readQueryFromClient", "epoll 可读唤醒，非阻塞抽干内核到达字节", "read"],
      ["processMultibulkBuffer", "按 RESP 长度状态机消费缓冲区直至拼齐整条命令", "argv"],
      ["processCommand", "查字典 → 验存在 → 验 Arity → 验 ACL → 判事务", "process"],
      ["call → setCommand", "计时包装并解析 NX/XX/EX，通过后落库 setKey", "handler"],
      ["addReply → connWrite", "先入输出缓冲队列，事件循环收尾批量刷出网卡", "send"]
    ],
    [
      ["Kernel Socket Bytes", "原始 TCP 字节流 → 追加至 sds 动态字符串 c->querybuf", "read"],
      ["c->argv[] (robj*)", "切分为 c->argc 个引用计数字符串对象 robj", "argv"],
      ["struct redisCommand*", "映射为静态命令元数据指针（含 proc 与 arity=-3）", "struct"],
      ["dictEntry + expires", "Value 尝试 EMBSTR/INT 紧凑编码后写入 db->dict", "write"],
      ["c->buf[16KB] + sentlen", "共享常量 shared.ok (+OK\\r\\n) 拷入静态缓冲等待滑窗续传", "add"]
    ],
    [
      ["1 次 read 系统调用", "避免每客户端一线程的上下文切换与栈内存消耗", "connection"],
      ["O(L) 线性单遍扫描", "$N 前缀定长跳跃，无需逐字符转义扫描（教学复杂度模型）", "argv"],
      ["O(1) SipHash 查表", "前置轻量整数比较拦截非法请求，避免无效深层调用", "arity"],
      ["O(1) 写入 + 渐进分摊", "若遇字典扩容，仅顺带分摊搬迁 1 个桶，严格控制尾延迟", "rehash"],
      ["批量合并 write syscall", "clients_pending_write 合并输出，大幅摊薄内核态切换成本", "add"]
    ],
    [
      ["连接层与命令层解耦", "networking.c 完全不感知具体业务命令语义", "connection"],
      ["二进制安全协议边界", "协议解析与键值存储彻底分离，天然支持任意二进制负载", "parse"],
      ["元数据表驱动卫兵", "新增命令零侵入自动复用框架级 Arity、ACL 与监控逻辑", "struct"],
      ["通用写语意复用", "SET / SETEX / PSETEX / SETNX 全部收敛至 setGenericCommand", "generic"],
      ["生产回复与传输解耦", "半包网络拥塞仅推进 sentlen 游标，绝不污染数据库事务层", "send"]
    ]
  ][idx];

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <div class="segments">
        ${lensNames.map((n, i) => `<button class="${i === idx ? "selected" : ""}" data-act="setLens:${i}">${n}</button>`).join("")}
      </div>
      <span class="badge mono">点击任意阶段卡片可直接唤出 Matuschak 源码抽屉</span>
    </div>
    <div class="lens-grid">
      ${matrix.map(([title, body, src], j) => `
        <button class="lens-card" style="text-align:left;align-items:flex-start;justify-content:flex-start" data-act="open:${src}">
          <span class="step-idx">STAGE 0${j + 1} · ${icon("code", 13)}</span>
          <strong style="font-size:0.9rem;color:var(--text)">${esc(title)}</strong>
          <p style="font-size:0.81rem;color:var(--dim);line-height:1.58">${esc(body)}</p>
        </button>
      `).join("")}
    </div>
  `;
}

/* Lesson-specific interactive experiments for Parts 1..7 */
function renderLessonExperiment(part) {
  if (part === 5) return renderAritySimulator();
  if (part === 4) return renderDesignSandbox();

  const step = state.lessonExp[part] || 0;
  if (part === 6) {
    const exists = state.nxKeyExists ?? true;
    const mode = step; // 0: SET, 1: SET NX, 2: SET XX
    const hadTtl = state.nxHadTtl ?? true;
    const keepTtl = !!state.nxKeepTtl;
    const willWrite = mode === 0 || (mode === 1 && !exists) || (mode === 2 && exists);
    const afterVal = willWrite ? "Alice" : (exists ? "Bob" : "(不存在)");
    const afterTtl = willWrite
      ? (keepTtl && exists && hadTtl ? "保留 90s (KEEPTTL)" : "无 (未传 KEEPTTL 时 removeExpire 会抹除旧 TTL！)")
      : (exists && hadTtl ? "保留原 90s" : "无");

    return `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
        <div class="segments">
          ${["普通 SET", "SET ... NX", "SET ... XX"].map((t, i) => `<button class="${i === mode ? "selected" : ""}" data-act="lessonExp:6:${i}">${t}</button>`).join("")}
        </div>
        <div class="actions">
          <button class="soft" data-act="toggleNxExists">前置状态：${exists ? 'db[0] 已有 name="Bob"' : "db[0] 中键不存在"}</button>
          <button class="soft" style="${keepTtl ? "border-color:var(--mint);color:var(--mint)" : ""}" data-act="toggleNxKeepTtl">${keepTtl ? "已附加 KEEPTTL" : "+ 附加 KEEPTTL 选项"}</button>
        </div>
      </div>
      <div class="console"><code><b>SET</b> name Alice ${["", "NX", "XX"][mode]}${keepTtl ? " KEEPTTL" : ""}</code></div>
      <div class="mem-card">
        <div class="kv-row"><span class="kv-key">写入前 db[0]["name"]</span><span class="kv-val">${exists ? '"Bob" (原 TTL: 90s)' : "NULL (键不存在)"}</span></div>
        <div class="kv-row"><span class="kv-key">setGenericCommand 判定</span><span class="kv-val ${willWrite ? "mutated" : "rejected"}">${willWrite ? "条件满足 → 进入 setKey 落库" : "条件不满足 → 提前 return 空回复 ($-1)"}</span></div>
        <div class="kv-row"><span class="kv-key">执行后 db[0]["name"]</span><span class="kv-val ${willWrite ? "mutated" : ""}">${esc(afterVal)}</span></div>
        <div class="kv-row"><span class="kv-key">执行后 TTL 状态 (db.c:313)</span><span class="kv-val">${esc(afterTtl)}</span></div>
      </div>
    `;
  }

  const miniLabs = {
    1: {
      tabs: ["1. TCP 刚建立连接", "2. 到达前半截字节", "3. 剩余字节到达"],
      stateTitle: ["connSetReadHandler 已登记回调，0 字节占用 CPU", "c->querybuf = \"*3\\r\\n$3\\r\\nSET\\r\\n$4\\r\\nna\"", "c->querybuf 追加补齐 \"me\\r\\n$5\\r\\nAlice\\r\\n\""],
      desc: [
        "createClient 创建专属客户端结构体并挂载到 conn->private_data，主线程立刻返回事件循环服务其他千百个连接。",
        "连接变为可读，readQueryFromClient 将收到的字节放进该客户端自己的 querybuf；因数据未齐，暂不调用命令执行。",
        "第二次可读事件到来，字节继续追加到同一个客户端的 querybuf 末尾，拼成完整 RESP 帧。"
      ]
    },
    2: {
      tabs: ["拆解 $3 SET", "拆解 $4 name", "拆解 $10 Alice Chen (含空格!)"],
      stateTitle: ["c->argv[0] = \"SET\" (argc = 1)", "c->argv[1] = \"name\" (argc = 2)", "c->argv[2] = \"Alice Chen\" (argc = 3)"],
      desc: [
        "*3 宣告共有 3 个元素；首项 $3 精确读取 3 字节作为命令名放入 argv[0]，注意命令名自身占用第 1 个参数计数！",
        "第二项 $4 精确读取 4 字节放入 argv[1]。",
        "第三项 $10 告诉解析器直接按偏移读取整整 10 个字节——中间的空格只是普通第 6 字节，根本不会被当作分隔符！"
      ]
    },
    3: {
      tabs: ["时刻 T1：A 半包停顿，B 完整就绪", "时刻 T2：A 网络终于补齐", "时刻 T3：假若某命令同步卡住 200ms"],
      stateTitle: ["A 原地保留半包缓冲 · 主线程立即执行 B 的 GET", "epoll 再次唤醒 A · 无缝续接刚才的 querybuf", "单线程 CPU 被占满 · 所有新就绪 fd 在 fired[] 外排队"],
      desc: [
        "A 在套接字上等待远端网卡发包的时间里，不触发可读事件，零 CPU 消耗；主线程丝滑处理已就绪的连接 B。",
        "A 的后半包到达内核缓冲区，aeApiPoll 返回 A 的 fd，解析器接着上次的 qb_pos 瞬间拼完并执行。",
        "看清多路复用的真实边界：它解决了『网络 I/O 慢不拖累别人』，但没让单主线程变成多核并行——CPU 密集大命令依然会阻塞后续请求！"
      ]
    },
    7: {
      tabs: ["阶段 1：addReply 入缓冲", "阶段 2：网络顺畅一次写完", "阶段 3：网络拥塞半包写出 (2/5 字节)"],
      stateTitle: ["c->buf = \"+OK\\r\\n\" (bufpos=5, sentlen=0)", "connWrite 返回 5 -> sentlen 归零，写出完毕", "connWrite 返回 2 -> c->sentlen = 2，保留 \"K\\r\\n\""],
      desc: [
        "setKey 写完字典后，addReply 仅把 5 字节拷入客户端内存缓冲 c->buf 并登记待写队列，尚未触发 socket write。",
        "事件循环统一调用 writeToClient，内核滑动窗口充裕时一次发出全部 5 字节，客户端收到 OK。",
        "内核窗口仅容下 2 字节时，Redis 只推进游标 c->sentlen = 2 并注册 AE_WRITABLE，下次可写时从 c->buf + 2 继续发，绝不重跑数据库命令！"
      ]
    }
  }[part];

  return `
    <div class="segments" style="margin-bottom:14px">
      ${miniLabs.tabs.map((t, i) => `<button class="${i === step ? "selected" : ""}" data-act="lessonExp:${part}:${i}">${esc(t)}</button>`).join("")}
    </div>
    ${part === 2 ? `
      <div class="resp-stream">
        <span class="resp-tok">*3</span>
        ${["$3  SET", "$4  name", "$10  Alice Chen"].map((s, j) => `<span class="resp-tok ${j === step ? "active" : ""}">${esc(s)}</span>`).join("")}
      </div>
    ` : ""}
    <div class="mem-card">
      <h4><span>教学模型状态快照</span><span class="badge mint mono">STEP 0${step + 1}</span></h4>
      <strong style="display:block;color:var(--mint);font:600 0.95rem var(--mono);margin-bottom:8px">${esc(miniLabs.stateTitle[step])}</strong>
      <p style="font-size:0.9rem;color:var(--text-soft);line-height:1.7">${esc(miniLabs.desc[step])}</p>
    </div>
  `;
}
