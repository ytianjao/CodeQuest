/* Authentic Redis 7.2.4 Source Evidence Graph
 * Enriched with CodeWilds Symbol Fingerprints, Edge Information Scent, Dark Currents & Spoiler-Shielded Deep Notes
 */
const REDIS_SNAPSHOT = {
  repo: "redis/redis",
  tag: "7.2.4",
  commit: "8f9c2d4",
  ringCoverage: "入口三环已就绪 (24 处核心证据锚点 · 2 条支线暗流 · 2 片迷雾边界)"
};

const SOURCES = {
  connection: {
    symbol: "createClient",
    hash: "sym_7a19c2",
    file: "src/networking.c",
    start: 127,
    end: 132,
    hi: [130],
    part: 1,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "TCP 连接建立后，Redis 创建 client 结构体并向连接层注册可读回调 readQueryFromClient，不会阻塞等待首条命令。",
    deepNote: "注意 connSetPrivateData(conn, c) 将 client* 绑定在连接私有指针上——这保证了后续 epoll 唤醒任意 fd 时，可在 O(1) 时间内找回该连接的专属缓冲区状态机，避免全局锁或连接表二次扫描。",
    structs: ["conn->read_handler = readQueryFromClient", "conn->private_data = client *c"],
    darkCurrents: ["TLS 握手连接下的异步延迟注册分支 (connTlsAccept)"],
    calls: [
      { to: "read", scent: "异步回调注册 · 可读事件唤醒", confidence: "lsp_exact" },
      { to: "event", scent: "底层委托 · AE_READABLE 事件派发", confidence: "lsp_exact" }
    ],
    lines: [
      "    connEnableTcpNoDelay(conn);",
      "    if (server.tcpkeepalive)",
      "        connKeepAlive(conn,server.tcpkeepalive);",
      "    connSetReadHandler(conn, readQueryFromClient);",
      "    connSetPrivateData(conn, c);",
      "}"
    ]
  },
  read: {
    symbol: "readQueryFromClient",
    hash: "sym_2b84e1",
    file: "src/networking.c",
    start: 2669,
    end: 2673,
    hi: [2669],
    part: 1,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "connRead 把内核缓冲区到达的字节追加进当前客户端专属的 c->querybuf（SDS 动态字符串），此时尚未识别命令语义。",
    deepNote: "如果开启了 io-threads-do-reads，读取与协议解析可卸载至 I/O 线程，但命令查表与状态机修改仍汇总回主线程串行执行，避免字典并发写锁开销。",
    structs: ["c->querybuf (sds 追加字节)", "qblen -> qblen + nread"],
    darkCurrents: ["client_max_querybuf_len (1GB) 缓冲区暴涨保护与连接强断"],
    calls: [
      { to: "parse", scent: "同步推进 · 尝试消费输入缓冲区", confidence: "lsp_exact" },
      { to: "connection", scent: "上游溯源 · 注册点 createClient", confidence: "lsp_exact" }
    ],
    lines: [
      "nread = connRead(c->conn, c->querybuf+qblen, readlen);",
      "if (nread == -1) {",
      "    if (connGetState(conn) == CONN_STATE_CONNECTED) {",
      "        return;",
      "    }"
    ]
  },
  parse: {
    symbol: "processInputBuffer",
    hash: "sym_4d90f3",
    file: "src/networking.c",
    start: 2552,
    end: 2557,
    hi: [2554, 2555],
    part: 2,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "querybuf 可能只有半条粘包请求，也可能连着多条 Pipeline 请求。RESP 数组以 '*' 开头进入 PROTO_REQ_MULTIBULK 分支。",
    deepNote: "当半包数据不足以凑齐声明的字节数时，processMultibulkBuffer 返回 C_ERR（代表数据未齐而非致命错误），循环立即 break 保留现场，绝不阻塞等待下一帧 TCP 包。",
    structs: ["c->reqtype (INLINE | MULTIBULK)", "c->qb_pos (消费游标)"],
    darkCurrents: ["Pipeline 批处理上限与客户端暂停 (CLIENT PAUSE) 中断位"],
    calls: [
      { to: "argv", scent: "定长切片 · 按 $N 字节组装 argv[]", confidence: "lsp_exact" },
      { to: "process", scent: "解析完备 · 移交命令执行总闸口", confidence: "lsp_exact" }
    ],
    lines: [
      "if (c->reqtype == PROTO_REQ_INLINE) {",
      "    if (processInlineBuffer(c) != C_OK) break;",
      "} else if (c->reqtype == PROTO_REQ_MULTIBULK) {",
      "    if (processMultibulkBuffer(c) != C_OK) break;",
      "} else {",
      "    serverPanic(\"Unknown request type\");"
    ]
  },
  argv: {
    symbol: "processMultibulkBuffer",
    hash: "sym_9c12a8",
    file: "src/networking.c",
    start: 2398,
    end: 2404,
    hi: [2398, 2399],
    part: 2,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "按协议头声明的 c->bulklen 精确截取字节构造 robj 字符串对象写入 c->argv[c->argc++]，内部空格原样保留，命令名本身占 argv[0]。",
    deepNote: "由于采用前缀长度 $N 二进制安全读取，哪怕 Value 里包含空格、换行符 \\r\\n 甚至 '\\0' 空字节，都不会像文本行协议那样被误切分。",
    structs: ["c->argv[c->argc++] = robj*", "c->qb_pos += bulklen + 2"],
    darkCurrents: ["超大参数 (>PROTO_MBULK_BIG_ARG) 零拷贝扩容优化"],
    calls: [
      { to: "parse", scent: "上游控制循环 · processInputBuffer", confidence: "lsp_exact" },
      { to: "lookup", scent: "后续消费 · 用 argv[0] 查命令字典", confidence: "lsp_exact" },
      { to: "arity", scent: "后续消费 · 用 argc 核对参数数量", confidence: "lsp_exact" }
    ],
    lines: [
      "    c->argv[c->argc++] =",
      "        createStringObject(c->querybuf+c->qb_pos,c->bulklen);",
      "    c->argv_len_sum += c->bulklen;",
      "    c->qb_pos += c->bulklen+2;",
      "}",
      "c->bulklen = -1;",
      "c->multibulklen--;"
    ]
  },
  poll: {
    symbol: "aeApiPoll 调用点",
    hash: "sym_31f0b7",
    file: "src/ae.c",
    start: 397,
    end: 399,
    hi: [399],
    part: 3,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "调用操作系统多路复用原语（Linux epoll_wait / macOS kevent），仅在任一 fd 就绪或最近定时器到期时返回。",
    deepNote: "超时指针 tvp 由最近一个 Time Event 的剩余毫秒数计算得出——这就是单线程既能零空转等待网络 I/O、又能准时跑 serverCron 后台巡检的核心衔接点。",
    structs: ["eventLoop->fired[]", "struct timeval *tvp"],
    darkCurrents: ["beforesleep / aftersleep 钩子中的集群槽位同步与快速过期抽查"],
    calls: [
      { to: "event", scent: "遍历就绪列表 · 分发读写处理器", confidence: "lsp_exact" },
      { to: "timer", scent: "同轮衔接 · 执行到期时间事件", confidence: "lsp_exact" }
    ],
    lines: [
      "/* Call the multiplexing API, will return only on timeout or when",
      " * some event fires. */",
      "numevents = aeApiPoll(eventLoop, tvp);"
    ]
  },
  event: {
    symbol: "aeProcessEvents",
    hash: "sym_6e44d9",
    file: "src/ae.c",
    start: 435,
    end: 439,
    hi: [435, 436],
    part: 3,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "单线程按序调用就绪 fd 的 rfileProc。慢客户端只要没凑齐包就不占用后续 CPU，但一旦某个同步命令执行耗时过长，后续已就绪事件必须排队。",
    deepNote: "注意第 438 行 fe = &eventLoop->events[fd] 重新取址：因为 rfileProc 执行期间如果触发客户端连接数上限扩容了 events 数组，旧指针可能悬垂！",
    structs: ["fe->rfileProc(eventLoop, fd, clientData, mask)"],
    darkCurrents: ["AE_BARRIER 读写反转标志（持久化刷盘前调整写回顺序）"],
    calls: [
      { to: "poll", scent: "前置阻塞点 · aeApiPoll", confidence: "lsp_exact" },
      { to: "read", scent: "动态函数指针 · 进入连接层读取", confidence: "heuristic" },
      { to: "timer", scent: "文件事件之后 · 触发时间事件", confidence: "lsp_exact" }
    ],
    lines: [
      "if (!invert && fe->mask & mask & AE_READABLE) {",
      "    fe->rfileProc(eventLoop,fd,fe->clientData,mask);",
      "    fired++;",
      "    fe = &eventLoop->events[fd]; /* Refresh in case of resize. */",
      "}"
    ]
  },
  timer: {
    symbol: "processTimeEvents",
    hash: "sym_19c8a4",
    file: "src/ae.c",
    start: 464,
    end: 466,
    hi: [466],
    part: 3,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "文件事件处理完毕后顺带推进时间事件（核心为 serverCron），承担主动过期抽样与空闲时字典渐进式 rehash。",
    deepNote: "时间事件与文件事件共享同一个主线程，因此 activeExpireCycle 与 dictRehash Increment 都必须严格设置微秒级时间上限，防止卡住正常请求。",
    structs: ["AE_TIME_EVENTS -> serverCron"],
    darkCurrents: ["server.hz 动态频率调节对 CPU 与过期回收延迟的折中"],
    calls: [
      { to: "expire", scent: "后台巡检 · 限制 25% CPU 抽查过期键", confidence: "lsp_exact" },
      { to: "rehash", scent: "空闲推进 · 每次迁移少量哈希桶", confidence: "lsp_exact" }
    ],
    lines: [
      "/* Check time events */",
      "if (flags & AE_TIME_EVENTS)",
      "    processed += processTimeEvents(eventLoop);"
    ]
  },
  register: {
    symbol: "populateCommandTable",
    hash: "sym_55a7c0",
    file: "src/server.c",
    start: 3036,
    end: 3040,
    hi: [3040],
    part: 4,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "服务启动期将编译生成的命令元数据（含 proc 函数指针、arity、flags）注册进全局字典 server.commands。",
    deepNote: "Redis 7.0+ 使用 src/commands/*.json 在构建期生成编译表，并在启动时同时写入 server.commands 与 server.orig_commands（应对 rename-command 配置）。",
    structs: ["dictAdd(server.commands, fullname, redisCommand*)"],
    darkCurrents: ["Module 动态注册新命令 (RM_CreateCommand) 如何热插入字典"],
    calls: [
      { to: "struct", scent: "元数据载体 · struct redisCommand", confidence: "lsp_exact" },
      { to: "lookup", scent: "运行期读取方 · lookupCommand", confidence: "lsp_exact" },
      { to: "set", scent: "声明源头 · commands/set.json", confidence: "lsp_exact" }
    ],
    lines: [
      "c->fullname = sdsnew(c->declared_name);",
      "if (populateCommandStructure(c) == C_ERR)",
      "    continue;",
      "",
      "retval1 = dictAdd(server.commands, sdsdup(c->fullname), c);"
    ]
  },
  lookup: {
    symbol: "lookupCommand",
    hash: "sym_88d1e2",
    file: "src/server.c",
    start: 3149,
    end: 3151,
    hi: [3150],
    part: 4,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "命令查找统一入口：以全局字典 server.commands 为表，传入 argv 与 argc 查找对应的 redisCommand 定义。",
    deepNote: "为什么还要传 argc 而非只传 argv[0]？因为 Redis 7 支持两级子命令（如 CONFIG GET、CLIENT KILL），当父命令含有 subcommands_dict 且 argc > 1 时需二次查子字典！",
    structs: ["server.commands (dict*)"],
    darkCurrents: ["两级子命令 subcommands_dict 的级联查找与严格模式 strict 校验"],
    calls: [
      { to: "dict", scent: "核心哈希检索 · O(1) 均摊查表", confidence: "lsp_exact" },
      { to: "register", scent: "数据来源 · 启动期注册表", confidence: "lsp_exact" }
    ],
    lines: [
      "struct redisCommand *lookupCommand(robj **argv, int argc) {",
      "    return lookupCommandLogic(server.commands,argv,argc,0);",
      "}"
    ]
  },
  dict: {
    symbol: "lookupCommandLogic",
    hash: "sym_73b9f1",
    file: "src/server.c",
    start: 3133,
    end: 3136,
    hi: [3134],
    part: 4,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "提取 argv[0]->ptr 作为命令名键（大小写不敏感字典哈希），O(1) 取出 struct redisCommand 指针。",
    deepNote: "server.commands 使用了自定义 dictType（commandTableDictType），其 hashFunction 与 keyCompare 均采用大小写无关的 siphash_nocase / strcasecmp，所以发 set 和 SET 命中同一桶。",
    structs: ["base_cmd = dictFetchValue(commands, argv[0]->ptr)"],
    darkCurrents: ["哈希碰撞退化防护：带随机种子的 SipHash 防 HashDoS 攻击"],
    calls: [
      { to: "struct", scent: "返回结构 · 包含 proc 与 arity", confidence: "lsp_exact" },
      { to: "rehash", scent: "底层机制支线 · 字典渐进式扩容", confidence: "lsp_exact" }
    ],
    lines: [
      "struct redisCommand *lookupCommandLogic(dict *commands, robj **argv, int argc, int strict) {",
      "    struct redisCommand *base_cmd = dictFetchValue(commands, argv[0]->ptr);",
      "    int has_subcommands = base_cmd && base_cmd->subcommands_dict;",
      "    if (argc == 1 || !has_subcommands) {"
    ]
  },
  struct: {
    symbol: "struct redisCommand",
    hash: "sym_04e2c9",
    file: "src/server.h",
    start: 2325,
    end: 2328,
    hi: [2326, 2327],
    part: 4,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "命令元数据中心：把处理函数指针 proc、参数数量契约 arity 以及行为标志位 flags 聚合在同一结构体中。",
    deepNote: "元数据驱动（Table-Driven Dispatch）的精髓：新增一条命令无需修改 processCommand 的任何分发代码，只需声明元数据即可自动获得统一的数量校验、ACL 鉴权、慢日志计时与事务入队能力。",
    structs: ["redisCommandProc *proc", "int arity (正数精确相等 / 负数表示 >= |N|)", "uint64_t flags"],
    darkCurrents: ["CMD_WRITE / CMD_DENYOOM 等 flags 如何驱动后续内存满拦截"],
    calls: [
      { to: "arity", scent: "字段消费方 · commandCheckArity", confidence: "lsp_exact" },
      { to: "call", scent: "函数指针调用方 · c->cmd->proc(c)", confidence: "lsp_exact" },
      { to: "set", scent: "实例定义 · SET (arity = -3)", confidence: "lsp_exact" }
    ],
    lines: [
      "int num_tips;",
      "redisCommandProc *proc; /* Command implementation */",
      "int arity; /* Number of arguments, it is possible to use -N to say >= N */",
      "uint64_t flags; /* Command flags, see CMD_*. */"
    ]
  },
  rehash: {
    symbol: "dictRehash",
    hash: "sym_c81a44",
    file: "src/dict.c",
    start: 295,
    end: 308,
    hi: [296, 307],
    part: 4,
    basis: "源码事实 · 支线证据",
    desc: "渐进式 rehash 核心循环：每次仅从旧表 ht[0] 搬迁 n 个非空桶至新表 ht[1]，且对连续空桶设置 n*10 访问上限。",
    deepNote: "为什么需要 empty_visits = n*10 上限？想象一张几百万桶的稀疏旧表只剩最后几个键，如果不限制单次跳过的空桶数量，一次 dictRehash(d, 1) 遍历数百万空槽照样会让单线程卡顿数十毫秒！",
    structs: ["d->ht_table[0] -> d->ht_table[1]", "d->rehashidx (搬迁游标)", "empty_visits = n*10"],
    darkCurrents: ["BGSAVE / BGREWRITEAOF 期间 dict_can_resize 抑制扩容以减少 Copy-on-Write 内存翻倍"],
    calls: [
      { to: "dict", scent: "关联主线 · 字典查找期间双表检索", confidence: "lsp_exact" },
      { to: "timer", scent: "后台驱动源 · serverCron 空闲搬迁", confidence: "lsp_exact" }
    ],
    lines: [
      "int dictRehash(dict *d, int n) {",
      "    int empty_visits = n*10; /* Max number of empty buckets to visit. */",
      "    unsigned long s0 = DICTHT_SIZE(d->ht_size_exp[0]);",
      "    unsigned long s1 = DICTHT_SIZE(d->ht_size_exp[1]);",
      "    if (dict_can_resize == DICT_RESIZE_FORBID || !dictIsRehashing(d)) return 0;",
      "    if (dict_can_resize == DICT_RESIZE_AVOID && ",
      "        ((s1 > s0 && s1 / s0 < dict_force_resize_ratio) ||",
      "         (s1 < s0 && s0 / s1 < dict_force_resize_ratio)))",
      "    {",
      "        return 0;",
      "    }",
      "",
      "    while(n-- && d->ht_used[0] != 0) {",
      "        dictEntry *de, *nextde;"
    ]
  },
  process: {
    symbol: "processCommand",
    hash: "sym_f019b3",
    file: "src/server.c",
    start: 3865,
    end: 3874,
    hi: [3865, 3871, 3872],
    part: 5,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "命令执行总卫兵：依次完成查表、命令存在性核验、基础参数数量校验；任一不通过立即写入错误回复并 return C_OK。",
    deepNote: "为什么拒绝命令后返回的是 C_OK 而不是 C_ERR？在 processCommand 的返回契约中，C_ERR 仅代表『客户端连接本身已被释放/销毁，调用方切勿再触碰 client 指针』；普通语法或数量报错后连接依然存活可继续收下一条命令，因此返回 C_OK！",
    structs: ["c->cmd = lookupCommand(c->argv, c->argc)", "rejectCommandSds(c, err)"],
    darkCurrents: ["暗流 1：ACLCheckAllPerm 细粒度键/命令权限拦截", "暗流 2：CLIENT_MULTI 事务状态下进入 queueMultiCommand 排队而非立即执行"],
    calls: [
      { to: "lookup", scent: "第 1 步 · O(1) 查出命令定义", confidence: "lsp_exact" },
      { to: "arity", scent: "第 2 步 · 早退拦截非法 argc", confidence: "lsp_exact" },
      { to: "acl", scent: "暗流卫兵 · 检查用户命令与键权限", confidence: "lsp_exact" },
      { to: "dispatch", scent: "全部放行 · 区分 MULTI 入队与 call 执行", confidence: "lsp_exact" }
    ],
    lines: [
      "c->cmd = c->lastcmd = c->realcmd = lookupCommand(c->argv,c->argc);",
      "sds err;",
      "if (!commandCheckExistence(c, &err)) {",
      "    rejectCommandSds(c, err);",
      "    return C_OK;",
      "}",
      "if (!commandCheckArity(c, &err)) {",
      "    rejectCommandSds(c, err);",
      "    return C_OK;",
      "}"
    ]
  },
  arity: {
    symbol: "commandCheckArity",
    hash: "sym_a472d0",
    file: "src/server.c",
    start: 3786,
    end: 3798,
    hi: [3787, 3788, 3794],
    part: 5,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "正数 arity 要求 argc 严格相等（如 GET 为 2）；负数 arity 编码最小参数下限 argc >= -arity（如 SET 为 -3）。",
    deepNote: "精妙的极简编码：仅靠一个有符号整数 int arity 就覆盖了定长命令（GET=2）与变长命令（SET=-3, DEL=-2），无需额外设计 min_args / max_args 两个字段。但它只管『个数够不够』，绝不管『选项配不配对』。",
    structs: ["c->cmd->arity", "c->argc"],
    darkCurrents: ["子命令的独立 arity 覆盖规则（如 CONFIG GET vs CONFIG RESETSTAT）"],
    calls: [
      { to: "set", scent: "元数据对照 · SET arity = -3", confidence: "lsp_exact" },
      { to: "get", scent: "元数据对照 · GET arity = 2", confidence: "lsp_exact" },
      { to: "del", scent: "元数据对照 · DEL arity = -2", confidence: "lsp_exact" },
      { to: "options", scent: "下一道关卡 · 进入 setCommand 检查选项语法", confidence: "lsp_exact" }
    ],
    lines: [
      "int commandCheckArity(client *c, sds *err) {",
      "    if ((c->cmd->arity > 0 && c->cmd->arity != c->argc) ||",
      "        (c->argc < -c->cmd->arity))",
      "    {",
      "        if (err) {",
      "            *err = sdsnew(NULL);",
      "            *err = sdscatprintf(*err, \"wrong number of arguments for '%s' command\", c->cmd->fullname);",
      "        }",
      "        return 0;",
      "    }",
      "",
      "    return 1;",
      "}"
    ]
  },
  set: {
    symbol: "SET 命令元数据",
    hash: "sym_1029fa",
    file: "src/commands/set.json",
    start: 5,
    end: 9,
    hi: [7, 8],
    part: 5,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "声明 SET 的 arity 为 -3（至少包含 SET、key、value 三项，后续可挂 NX/XX/EX/PX/GET/KEEPTTL），处理函数绑定 setCommand。",
    deepNote: "JSON 命令规范还声明了 key_specs（第 1 个键的位置与读写标记），使集群槽位校验（CLUSTERDOWN / MOVED）同样能在进入 setCommand 前由框架层统一拦截。",
    structs: ["arity: -3", "function: setCommand"],
    darkCurrents: ["setGetKeys 在集群模式下提取目标 Slot 的前置校验"],
    calls: [
      { to: "arity", scent: "校验执行处 · commandCheckArity", confidence: "lsp_exact" },
      { to: "handler", scent: "绑定实现 · setCommand", confidence: "lsp_exact" }
    ],
    lines: [
      "\"group\": \"string\",",
      "\"since\": \"1.0.0\",",
      "\"arity\": -3,",
      "\"function\": \"setCommand\",",
      "\"get_keys_function\": \"setGetKeys\","
    ]
  },
  get: {
    symbol: "GET 命令元数据",
    hash: "sym_1030fb",
    file: "src/commands/get.json",
    start: 5,
    end: 9,
    hi: [7, 8],
    part: 5,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "arity 为正数 2：必须恰好包含 GET 与 key 两项，多传任何参数都会在 commandCheckArity 直接拦截。",
    deepNote: "如果需要一次读取多个键，Redis 提供了 arity = -2 的 MGET 命令，保持单键 GET 路径极简零选项解析开销。",
    structs: ["arity: 2", "function: getCommand"],
    darkCurrents: [],
    calls: [{ to: "arity", scent: "校验执行处 · argc != 2 即拒绝", confidence: "lsp_exact" }],
    lines: [
      "\"group\": \"string\",",
      "\"since\": \"1.0.0\",",
      "\"arity\": 2,",
      "\"function\": \"getCommand\",",
      "\"command_flags\": ["
    ]
  },
  del: {
    symbol: "DEL 命令元数据",
    hash: "sym_1031fc",
    file: "src/commands/del.json",
    start: 5,
    end: 9,
    hi: [7, 8],
    part: 5,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "arity 为负数 -2：至少包含 DEL 与 1 个 key，允许一次传入多个 key 批量删除。",
    deepNote: "删除超大集合键时同步释放内存可能阻塞主线程，因此 Redis 另提供相同 arity = -2 的 UNLINK 命令将实际释放卸载至后台 bio 线程。",
    structs: ["arity: -2", "function: delCommand"],
    darkCurrents: ["DEL 同步回收 vs UNLINK 异步惰性回收线程"],
    calls: [{ to: "arity", scent: "校验执行处 · argc >= 2 放行", confidence: "lsp_exact" }],
    lines: [
      "\"group\": \"generic\",",
      "\"since\": \"1.0.0\",",
      "\"arity\": -2,",
      "\"function\": \"delCommand\",",
      "\"command_flags\": ["
    ]
  },
  acl: {
    symbol: "ACLCheckAllPerm",
    hash: "sym_5e71b2",
    file: "src/server.c",
    start: 3927,
    end: 3932,
    hi: [3928, 3929],
    part: 5,
    basis: "源码事实 · 暗流证据",
    desc: "processCommand 中的权限暗流：数量检查通过后，继续核验当前连接用户是否拥有执行该命令及访问目标 Key 模式与 Pub/Sub 频道的权限。",
    deepNote: "这解释了为什么 commandCheckArity 必须放在 ACLCheckAllPerm 之前：如果连参数数量都不够（例如缺了 argv[1] key），ACL 去提取目标 key 匹配权限规则就会越界访问！",
    structs: ["c->user (ACL 规则集)", "acl_errpos (违规参数下标)"],
    darkCurrents: ["ACL 日志环形缓冲区记录最近违规事件"],
    calls: [
      { to: "process", scent: "所属主干 · processCommand", confidence: "lsp_exact" },
      { to: "dispatch", scent: "后续阶段 · maxmemory / MULTI / call", confidence: "lsp_exact" }
    ],
    lines: [
      "int acl_errpos;",
      "int acl_retval = ACLCheckAllPerm(c,&acl_errpos);",
      "if (acl_retval != ACL_OK) {",
      "    addACLLogEntry(c,acl_retval,(c->flags & CLIENT_MULTI) ? ACL_LOG_CTX_MULTI : ACL_LOG_CTX_TOPLEVEL,acl_errpos,NULL,NULL);",
      "    sds msg = getAclErrorMessage(acl_retval, c->user, c->cmd, c->argv[acl_errpos]->ptr, 0);",
      "    rejectCommandFormat(c, \"-NOPERM %s\", msg);"
    ]
  },
  dispatch: {
    symbol: "processCommand · 分发点",
    hash: "sym_91a3d4",
    file: "src/server.c",
    start: 4155,
    end: 4160,
    hi: [4160],
    part: 6,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "所有前置关卡（存在性、Arity、ACL、集群重定向、内存淘汰、MULTI 事务排队）全部通过后，正式进入 call(c, CMD_CALL_FULL)。",
    deepNote: "若客户端处于 MULTI 事务模式且当前不是 EXEC/DISCARD/WATCH，命令在此处直接被 queueMultiCommand 深拷贝入队并返回 +QUEUED，根本不会触发 setCommand！",
    structs: ["c->flags & CLIENT_MULTI", "CMD_CALL_FULL"],
    darkCurrents: ["CLIENT_MULTI 事务入队时语法错误（如 SET k v EX）究竟何时才暴露？"],
    calls: [
      { to: "call", scent: "常规直通路径 · 包装监控与慢日志", confidence: "lsp_exact" },
      { to: "process", scent: "同函数入口 · 前置校验段", confidence: "lsp_exact" }
    ],
    lines: [
      "    queueMultiCommand(c, cmd_flags);",
      "    addReply(c,shared.queued);",
      "} else {",
      "    int flags = CMD_CALL_FULL;",
      "    if (client_reprocessing_command) flags |= CMD_CALL_REPROCESSING;",
      "    call(c,flags);"
    ]
  },
  call: {
    symbol: "call",
    hash: "sym_b382e5",
    file: "src/server.c",
    start: 3516,
    end: 3521,
    hi: [3519],
    part: 6,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "统一命令执行包装器：记录单调时钟耗时、执行 c->cmd->proc(c) 函数指针，并在事后统一处理慢查询记录、AOF 追加与主从复制传播。",
    deepNote: "通过 server.dirty 计数器检测数据是否真正发生了变更：例如 SET key val NX 因键已存在而未写入时，server.dirty 不变，call() 就不会向 AOF 与从库广播冗余写指令！",
    structs: ["c->cmd->proc(c)", "monotonic_start", "server.dirty"],
    darkCurrents: ["alsoPropagate / propagateNow 主从复制与 AOF 写扩散机制"],
    calls: [
      { to: "handler", scent: "函数指针派发 · setCommand", confidence: "heuristic" },
      { to: "struct", scent: "指针定义处 · redisCommand.proc", confidence: "lsp_exact" }
    ],
    lines: [
      "if (monotonicGetType() == MONOTONIC_CLOCK_HW)",
      "    monotonic_start = getMonotonicUs();",
      "",
      "c->cmd->proc(c);",
      "",
      "exitExecutionUnit();"
    ]
  },
  handler: {
    symbol: "setCommand",
    hash: "sym_d640a1",
    file: "src/t_string.c",
    start: 295,
    end: 306,
    hi: [300, 305],
    part: 6,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "先调用选项状态机解析 NX/XX/EX/PX/KEEPTTL/GET，语法不合法直接提前返回；合法则尝试紧凑编码 Value 并移交 setGenericCommand。",
    deepNote: "注意第 304 行 tryObjectEncoding(c->argv[2])：如果存入的 Value 是短整数（如 '42'）或 <=44 字节短字符串，Redis 会就地转为 INT 编码或 EMBSTR 连续内存块，省掉一次堆分配与指针跳转。",
    structs: ["int flags (OBJ_SET_NX | OBJ_EX ...)", "robj *expire"],
    darkCurrents: ["tryObjectEncoding 的 EMBSTR (<=44B) 与共享小整数池优化"],
    calls: [
      { to: "options", scent: "第 1 步 · 扩展选项语法与互斥校验", confidence: "lsp_exact" },
      { to: "generic", scent: "第 2 步 · NX/XX 条件门禁与落库", confidence: "lsp_exact" },
      { to: "test", scent: "官方测试证据 · string.tcl", confidence: "lsp_exact" }
    ],
    lines: [
      "void setCommand(client *c) {",
      "    robj *expire = NULL;",
      "    int unit = UNIT_SECONDS;",
      "    int flags = OBJ_NO_FLAGS;",
      "",
      "    if (parseExtendedStringArgumentsOrReply(c,&flags,&unit,&expire,COMMAND_SET) != C_OK) {",
      "        return;",
      "    }",
      "",
      "    c->argv[2] = tryObjectEncoding(c->argv[2]);",
      "    setGenericCommand(c,flags,c->argv[1],c->argv[2],expire,unit,NULL,NULL);",
      "}"
    ]
  },
  options: {
    symbol: "parseExtendedStringArgumentsOrReply",
    hash: "sym_e118c7",
    file: "src/t_string.c",
    start: 243,
    end: 250,
    hi: [247, 250],
    part: 5,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "选项解析状态机：识别 EX 时同时检查互斥位（不能与 KEEPTTL/EXAT/PX 等并存）且必须存在下一个参数 next 作为秒数，否则落入 syntax error。",
    deepNote: "这就是『SET name Alice EX』4 个参数能过 commandCheckArity（4 >= 3），却依然在此处因 next == NULL 触发 -ERR syntax error 的精确源码证据！两层校验职责彻底解耦。",
    structs: ["robj *next = (j == argc-1) ? NULL : argv[j+1]", "*flags |= OBJ_EX"],
    darkCurrents: ["NX 与 XX 同时传入时的互斥位拒绝逻辑"],
    calls: [
      { to: "syntax", scent: "匹配失败出口 · 返回 -ERR syntax error", confidence: "lsp_exact" },
      { to: "handler", scent: "调用方 · setCommand", confidence: "lsp_exact" }
    ],
    lines: [
      "} else if ((opt[0] == 'e' || opt[0] == 'E') &&",
      "           (opt[1] == 'x' || opt[1] == 'X') && opt[2] == '\\0' &&",
      "           !(*flags & OBJ_KEEPTTL) && !(*flags & OBJ_EXAT) &&",
      "           !(*flags & OBJ_PX) && !(*flags & OBJ_PXAT) && next)",
      "{",
      "    *flags |= OBJ_EX;",
      "    *expire = next;"
    ]
  },
  syntax: {
    symbol: "syntaxerr 拒绝分支",
    hash: "sym_e119c8",
    file: "src/t_string.c",
    start: 285,
    end: 289,
    hi: [286],
    part: 5,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "任何未知选项、互斥选项冲突或缺少数值参数的 EX/PX，统一在此处向客户端写入 shared.syntaxerr 并返回 C_ERR 中止写入。",
    deepNote: "使用全局预分配的 shared.syntaxerr 对象（\"-ERR syntax error\\r\\n\"），避免在高频异常路径上反复执行字符串格式化与内存分配。",
    structs: ["shared.syntaxerr (-ERR syntax error)"],
    darkCurrents: [],
    calls: [{ to: "options", scent: "所属状态机 · parseExtendedStringArgumentsOrReply", confidence: "lsp_exact" }],
    lines: [
      "    } else {",
      "        addReplyErrorObject(c,shared.syntaxerr);",
      "        return C_ERR;",
      "    }",
      "}"
    ]
  },
  generic: {
    symbol: "setGenericCommand",
    hash: "sym_39f4b6",
    file: "src/t_string.c",
    start: 99,
    end: 112,
    hi: [99, 100, 105, 112],
    part: 6,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "先查当前库确认键是否存在（found）：若 NX 遇键已存在或 XX 遇键不存在，直接写回空回复（nil）并 return；满足条件才调用 setKey 真正落库。",
    deepNote: "注意 lookupKeyWrite 在判断 found 之前会先隐式触发 expireIfNeeded（惰性过期）！也就是说如果旧键虽然还在内存里但 TTL 已到期，会先被当场物理清除，found 变为 false，此时 SET NX 就能成功写入！",
    structs: ["found = (lookupKeyWrite(c->db, key) != NULL)", "shared.null[c->resp] ($-1\\r\\n)"],
    darkCurrents: ["SET key val NX GET 组合选项下如何一边先读回旧值一边放弃写入"],
    calls: [
      { to: "write", scent: "条件放行 · 写入或覆盖数据库字典", confidence: "lsp_exact" },
      { to: "reply", scent: "写后收尾 · 压入 +OK 回复对象", confidence: "lsp_exact" },
      { to: "test", scent: "测试契约 · 连续两次 NX 验证", confidence: "lsp_exact" }
    ],
    lines: [
      "if ((flags & OBJ_SET_NX && found) ||",
      "    (flags & OBJ_SET_XX && !found))",
      "{",
      "    if (!(flags & OBJ_SET_GET)) {",
      "        addReply(c, abort_reply ? abort_reply : shared.null[c->resp]);",
      "    }",
      "    return;",
      "}",
      "",
      "setkey_flags |= ((flags & OBJ_KEEPTTL) || expire) ? SETKEY_KEEPTTL : 0;",
      "setkey_flags |= found ? SETKEY_ALREADY_EXIST : SETKEY_DOESNT_EXIST;",
      "",
      "setKey(c,c->db,key,val,setkey_flags);"
    ]
  },
  write: {
    symbol: "setKey",
    hash: "sym_72c0d8",
    file: "src/db.c",
    start: 305,
    end: 314,
    hi: [306, 310, 313],
    part: 6,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "数据库字典落库层：新键走 dbAdd，旧键走 dbSetValue 替换值；注意默认情况下若未带 KEEPTTL，第 313 行会主动清除该键原有的过期时间！",
    deepNote: "无数生产环境踩过的巨坑就藏在第 313 行：对一个带 TTL 的键再次执行普通 SET key new_val（未传 KEEPTTL 或新 EX），removeExpire(db, key) 会把旧 TTL 抹掉使其变成永不过期键！",
    structs: ["db->dict (主键值表)", "db->expires (过期时间戳子表)", "signalModifiedKey (破坏 WATCH 乐观锁)"],
    darkCurrents: ["signalModifiedKey 如何通知所有 WATCH 了该键的客户端令其 EXEC 事务流产"],
    calls: [
      { to: "expire", scent: "关联支线 · 过期子表与内存回收权衡", confidence: "lsp_exact" },
      { to: "reply", scent: "返回上层 · 准备 +OK 响应", confidence: "lsp_exact" }
    ],
    lines: [
      "if (!keyfound) {",
      "    dbAdd(db,key,val);",
      "} else if (keyfound<0) {",
      "    dbAddInternal(db,key,val,1);",
      "} else {",
      "    dbSetValue(db,key,val,1,NULL);",
      "}",
      "incrRefCount(val);",
      "if (!(flags & SETKEY_KEEPTTL)) removeExpire(db,key);",
      "if (!(flags & SETKEY_NO_SIGNAL)) signalModifiedKey(c,db,key);"
    ]
  },
  expire: {
    symbol: "activeExpireCycle 阈值契约",
    hash: "sym_84d2f0",
    file: "src/expire.c",
    start: 109,
    end: 114,
    hi: [109, 111],
    part: 6,
    basis: "源码事实 · 支线证据",
    desc: "主动过期采用概率抽样 + CPU 时间红线（最多占 25% CPU）：每轮每库随机抽查 20 个带 TTL 的键，若过期比例高于 10% 则继续下一轮抽查。",
    deepNote: "为什么不用定时器为每个 Key 挂一个精准到期回调？如果百万个 Key 各自维护内核定时器或最小堆删除回调，大量 Key 同时到期（缓存雪崩）会瞬间锁死单线程；『访问时惰性删除 + 后台 25% CPU 预算抽样』完美平滑了尾延迟。",
    structs: ["ACTIVE_EXPIRE_CYCLE_KEYS_PER_LOOP = 20", "SLOW_TIME_PERC = 25%"],
    darkCurrents: ["主从复制下从库为什么不自己主动物理删除过期键，而要等主库发 DEL？"],
    calls: [
      { to: "timer", scent: "触发源 · serverCron 周期调用", confidence: "lsp_exact" },
      { to: "write", scent: "写入侧关联 · db->expires 字典", confidence: "lsp_exact" }
    ],
    lines: [
      "#define ACTIVE_EXPIRE_CYCLE_KEYS_PER_LOOP 20 /* Keys for each DB loop. */",
      "#define ACTIVE_EXPIRE_CYCLE_FAST_DURATION 1000 /* Microseconds. */",
      "#define ACTIVE_EXPIRE_CYCLE_SLOW_TIME_PERC 25 /* Max % of CPU to use. */",
      "#define ACTIVE_EXPIRE_CYCLE_ACCEPTABLE_STALE 10 /* % of stale keys after which",
      "                                                   we do extra efforts. */"
    ]
  },
  test: {
    symbol: "官方单元契约 · string.tcl",
    hash: "sym_99e3a1",
    file: "tests/unit/type/string.tcl",
    start: 511,
    end: 522,
    hi: [515, 522],
    part: 6,
    basis: "测试证据 · Snapshot 7.2.4",
    desc: "Redis 官方 Tcl 测试套件直接固化了两条行为契约：非法扩展选项必抛 *syntax* 错误；连续两次 NX 写同一键返回值分别为 OK 与空串，最终值为第一次写入的 1。",
    deepNote: "测试即最诚实的行为规格说明书——静态代码阅读容易遗漏隐式前置条件，将单元测试断言绑定为学习证据可形成闭环核验。",
    structs: ["Expected: {OK {} 1}"],
    darkCurrents: [],
    calls: [
      { to: "generic", scent: "被测实现 · setGenericCommand", confidence: "lsp_exact" },
      { to: "options", scent: "被测实现 · 选项语法解析", confidence: "lsp_exact" }
    ],
    lines: [
      "test {Extended SET can detect syntax errors} {",
      "    set e {}",
      "    catch {r set foo bar non-existing-option} e",
      "    set e",
      "} {*syntax*}",
      "",
      "test {Extended SET NX option} {",
      "    r del foo",
      "    set v1 [r set foo 1 nx]",
      "    set v2 [r set foo 2 nx]",
      "    list $v1 $v2 [r get foo]",
      "} {OK {} 1}"
    ]
  },
  reply: {
    symbol: "setGenericCommand · 写回阶段",
    hash: "sym_41c9e0",
    file: "src/t_string.c",
    start: 128,
    end: 130,
    hi: [129],
    part: 7,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "落库完成后，若未携带 GET 选项，调用 addReply 将全局共享对象 shared.ok（\"+OK\\r\\n\"）排入当前客户端的输出缓冲。",
    deepNote: "注意此时 setCommand 即将返回，但内核 socket write 系统调用往往还没发生！把内存排入缓冲与系统调用写出分离，使 Redis 能在每轮事件循环末尾批量合并写出（writeToClient），大幅减少 syscall 次数。",
    structs: ["shared.ok (+OK\\r\\n)"],
    darkCurrents: [],
    calls: [
      { to: "ok", scent: "全局常量池 · shared.ok 定义", confidence: "lsp_exact" },
      { to: "add", scent: "缓冲写入 · addReply", confidence: "lsp_exact" }
    ],
    lines: [
      "if (!(flags & OBJ_SET_GET)) {",
      "    addReply(c, ok_reply ? ok_reply : shared.ok);",
      "}"
    ]
  },
  ok: {
    symbol: "shared.ok 预分配常量",
    hash: "sym_42c9e1",
    file: "src/server.c",
    start: 1825,
    end: 1827,
    hi: [1826],
    part: 7,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "RESP2 简单字符串以 '+' 起始、'\\r\\n' 结尾，共 5 个字节。所有客户端共享同一个只读 shared.ok 对象避免重复分配。",
    deepNote: "RESP3 模式下许多类型拥有更丰富的语义头，但基础 +OK\\r\\n 在 RESP2 与 RESP3 中完全兼容。",
    structs: ["+OK\\r\\n (5 bytes)"],
    darkCurrents: [],
    calls: [{ to: "add", scent: "消费位置 · addReply", confidence: "lsp_exact" }],
    lines: [
      "/* Shared command responses */",
      "shared.ok = createObject(OBJ_STRING,sdsnew(\"+OK\\r\\n\"));",
      "shared.emptybulk = createObject(OBJ_STRING,sdsnew(\"$0\\r\\n\\r\\n\"));"
    ]
  },
  add: {
    symbol: "addReply",
    hash: "sym_63a8b5",
    file: "src/networking.c",
    start: 434,
    end: 439,
    hi: [436, 438],
    part: 7,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "prepareClientToWrite 将当前客户端挂入 server.clients_pending_write 待写队列，随后把响应字节拷入固定缓冲区 c->buf（16KB）或溢出回复链表 c->reply。",
    deepNote: "双层输出缓冲设计：绝大多数短回复（如 +OK\\r\\n）直接写进 client 结构体自带的 16KB 静态数组 c->buf，零堆分配；只有大 Value 或慢消费者积压超过 16KB 时才退化到动态链表 c->reply。",
    structs: ["c->buf[PROTO_REPLY_CHUNK_BYTES] (16KB)", "c->reply (list*)", "server.clients_pending_write"],
    darkCurrents: ["client-output-buffer-limit 慢消费者输出积压爆内存时的保护断连"],
    calls: [
      { to: "send", scent: "事件循环收尾 · connWrite 刷入内核网卡缓冲", confidence: "lsp_exact" },
      { to: "reply", scent: "上游调用点 · setGenericCommand", confidence: "lsp_exact" }
    ],
    lines: [
      "void addReply(client *c, robj *obj) {",
      "    if (prepareClientToWrite(c) != C_OK) return;",
      "",
      "    if (sdsEncodedObject(obj)) {",
      "        _addReplyToBufferOrList(c,obj->ptr,sdslen(obj->ptr));",
      "    } else if (obj->encoding == OBJ_ENCODING_INT) {"
    ]
  },
  send: {
    symbol: "writeToClient · connWrite",
    hash: "sym_79f1d3",
    file: "src/networking.c",
    start: 1915,
    end: 1918,
    hi: [1916, 1918],
    part: 7,
    basis: "源码事实 · Snapshot 7.2.4",
    desc: "真正执行非阻塞 socket write：以 c->sentlen 记录当前块已发出的字节偏移。若内核滑动窗口已满只发出一半，保留 sentlen 等下次 AE_WRITABLE 就绪接着发。",
    deepNote: "这彻底回答了『半包写出怎么办』：命令在数据库层面早已原子执行完毕，绝不能也不需要重跑一遍 SET；只需在连接层推进 c->sentlen 字节游标即可实现无损续传。",
    structs: ["c->buf + c->sentlen", "c->bufpos - c->sentlen"],
    darkCurrents: [],
    calls: [{ to: "add", scent: "数据来源 · addReply 入队缓冲", confidence: "lsp_exact" }],
    lines: [
      "} else if (c->bufpos > 0) {",
      "    *nwritten = connWrite(c->conn, c->buf + c->sentlen, c->bufpos - c->sentlen);",
      "    if (*nwritten <= 0) return C_ERR;",
      "    c->sentlen += *nwritten;"
    ]
  }
};
