/* CodeQuest Guided Mainline Curriculum, Obra Dinn Triplet Challenge & Fog-of-War Cognitive Atlas Data */

const QUEST_COURSE = [
  null,
  {
    id: 1,
    title: "网络接入",
    defaultAlias: "非阻塞连接迎宾台",
    question: "客户端刚连上 Redis，谁来等第一条命令？",
    example: "redis-cli -h 127.0.0.1 -p 6379",
    tag: "TCP 三次握手刚完成 · 0 字节到达",
    choices: [
      "为每个新连接派生一个专属工作线程阻塞等待读取",
      "创建客户端对象并注册读取回调，交还事件循环等待可读事件",
      "连接建立瞬间立即调用 setCommand 准备写库"
    ],
    correct: 1,
    hint: "刚建立 TCP 连接时，客户端可能连一个字节都还没敲。如果主线程停在这里等它，其他几千个连接怎么办？",
    why: "Redis 在 createClient 中分配专属的 client 结构体，并通过 connSetReadHandler 将 readQueryFromClient 注册为可读回调，随后立刻交回主线程。只有内核通知该连接可读时，字节才会被读入这个客户端自己的 querybuf。",
    src: "connection",
    more: "read",
    goal: "解释新连接读取回调的注册与每客户端独立 querybuf 隔离",
    activity: "连接生命周期与独立输入缓冲实验",
    challenge: "客户端 B 也连上了，但目前只有客户端 B 发来了请求字节。这批字节应该追加到哪里？",
    variants: [
      "客户端 A 的输出回复缓冲区 c->buf",
      "所有连接共享的一块全局静态命令输入数组",
      "客户端 B 自己绑定的 c->querybuf 输入缓冲区"
    ],
    answer: 2,
    reason: "每个连接拥有互相隔离的 client 结构体与 querybuf。读回调通过 conn->private_data 精确取回客户端 B 的实例追加字节。",
    next: "字节已经流进 querybuf 了。如果一个字符串值内部恰好有空格，Redis 怎么知道参数边界在哪里？",
    darkCount: 1
  },
  {
    id: 2,
    title: "协议解析",
    defaultAlias: "RESP 定长字节切片器",
    question: "字符串值里带有空格，Redis 会把它误拆成两个参数吗？",
    example: "SET name \"Alice Chen\"",
    tag: "RESP2 多批量字符串数组 (*3)",
    choices: [
      "会，解析器遇到任何空格都会切分出新参数",
      "不会，RESP 协议在每个参数前显式声明了精确字节长度 ($N)",
      "会，只有键名允许带空格，值带空格必须经过 Base64 转义"
    ],
    correct: 1,
    hint: "观察 RESP 批量字符串的前缀：`$10\\r\\nAlice Chen\\r\\n`，开头的 `$10` 告诉了解析器什么？",
    why: "RESP 数组先以 `*3` 声明共有 3 项元素，每项批量字符串再以 `$N` 声明精确字节数。processMultibulkBuffer 直接按 `bulklen` 长度切片创建 robj 放入 `c->argv[c->argc++]`，中间的空格甚至二进制零字节都原样保留，且命令名 `SET` 自身计为 `argv[0]`。",
    src: "parse",
    more: "argv",
    goal: "根据 RESP 长度前缀还原 argc/argv 并识别二进制安全边界",
    activity: "RESP 字节流协议拆解器",
    challenge: "客户端以标准 RESP 数组发送 `SET city \"New York\"`，解析完成后 `c->argc` 的值是多少？",
    variants: [
      "3 —— argv[0]=SET, argv[1]=city, argv[2]=New York",
      "4 —— New 与 York 中间的空格会拆成两项",
      "2 —— argc 只统计业务键值参数，不统计命令名"
    ],
    answer: 0,
    reason: "命令名 SET 位于 argv[0] 同样计入 argc，而 \"$8\\r\\nNew York\\r\\n\" 按 8 字节整体读入 argv[2]，共 3 项。",
    next: "完整请求能读懂了。但如果某个慢网络客户端只发来半截命令就卡住，其他客户端会被迫干等它吗？",
    darkCount: 1
  },
  {
    id: 3,
    title: "事件循环",
    defaultAlias: "单线程多路复用心脏",
    question: "连接 A 网络极慢只发来半条命令，连接 B 的完整请求需要等 A 吗？",
    example: "Conn A: \"SET na...\" (半包)  |  Conn B: \"GET city\" (已就绪)",
    tag: "aeApiPoll + 单线程事件分发",
    choices: [
      "必须等连接 A 的剩余字节收齐，否则缓冲区游标会错乱",
      "直接把发半包的慢连接 A 强制断开，再处理连接 B",
      "保留 A 已收到的半包在 A 的 querybuf 中，立即处理已就绪的连接 B"
    ],
    correct: 2,
    hint: "回想第 1 节：A 和 B 的输入缓冲区是共用的还是各自独立的？套接字暂时没新数据时 epoll 会唤醒谁？",
    why: "解析器发现 A 的字节尚未凑齐 `$N` 声明长度时立刻退出循环保留 A 的 `querybuf` 现场；事件循环继续分发本轮已就绪的连接 B。等待网络传输的时间完全不占用主线程 CPU。",
    src: "event",
    more: "poll",
    goal: "区分网络 I/O 等待并发与单线程 CPU 执行串行的边界",
    activity: "双连接交错就绪与单线程阻塞边界模拟",
    challenge: "如果主线程此刻正在执行一条耗时 200ms 的重型同步命令，其他套接字上已经到达并就绪的请求会怎样？",
    variants: [
      "由操作系统内核自动迁移到备用进程并行处理",
      "必须排队等待主线程执行完当前命令、重新回到下一轮事件循环",
      "立即抢占中断当前同步命令，优先响应短请求"
    ],
    answer: 1,
    reason: "I/O 多路复用消除了『干等网络』的阻塞，但命令核心执行仍在单主线程串行推进——一旦某次同步 CPU 计算过久，后续就绪事件就会感知到尾延迟。",
    next: "完整参数数组 argv 已经就位。面对四百多条 Redis 命令，主线程怎样瞬间找到 SET 对应的 C 函数？",
    darkCount: 2
  },
  {
    id: 4,
    title: "命令查找",
    defaultAlias: "O(1) 命令元数据字典",
    question: "面对数百条内置命令，Redis 怎样找到 `SET` 对应的处理函数？",
    example: "SET name Alice",
    tag: "c->argv[0] = \"SET\"",
    choices: [
      "以命令名 argv[0] 查询全局命令哈希字典 server.commands",
      "先以键名 argv[1] 查询数据库字典，从键对象反查命令函数",
      "每次执行时按字母顺序二分扫描磁盘上的 commands/set.json"
    ],
    correct: 0,
    hint: "`GET name` 和 `SET name Alice` 操作的是同一个键名 `name`，调用的 C 函数却完全不同——谁才是区分它们的唯一线索？",
    why: "Redis 启动时将所有命令元数据注入 `server.commands` 哈希表。运行期 `lookupCommand` 用 `argv[0]` 以均摊 O(1) 查出 `struct redisCommand`，一次性拿到处理函数指针 `proc`、参数契约 `arity` 与权限/写标志 `flags`。",
    src: "lookup",
    more: "struct",
    goal: "解释元数据驱动查表机制，并比较不同分发结构的复杂度权衡",
    activity: "架构设计权衡沙盘：如果你来设计命令分发器",
    challenge: "客户端随后发来 `GET name`。要定位新的处理函数，lookupCommand 首先拿哪一项去查哪个表？",
    variants: [
      "拿数据库里存的旧值 Alice 去查类型编码表",
      "拿键名 name 去查当前数据库 db->dict",
      "拿命令名 GET (argv[0]) 去查全局命令表 server.commands"
    ],
    answer: 2,
    reason: "命令分发与数据库里存了什么键无关。必须先按命令名查出 getCommand 定义，进入执行阶段才会去访问数据库字典。",
    next: "查出的 redisCommand 结构体里除了 proc，还躺着一个 `arity = -3`。如果用户漏写了 value，它会在哪一层被拦下？",
    darkCount: 1,
    rumorBranch: "rehash"
  },
  {
    id: 5,
    title: "参数校验",
    defaultAlias: "Arity 负数下限前置卫兵",
    question: "如果客户端只发了 `SET name`（缺少 value），Redis 会怎么做？",
    example: "SET name",
    tag: "缺少 value · argc = 2",
    missingSlot: "value",
    choices: [
      "自动补一个空字符串 \"\" 作为默认值继续写入数据库",
      "在进入 setCommand 之前，由 processCommand 依据 arity 提前拦截报错",
      "先进入 setCommand 尝试读取 argv[2]，发现空指针后再回滚事务"
    ],
    correct: 1,
    hint: "你刚刚在命令表里看到了 `arity` 字段！既然查表结束后就已经知道了每条命令需要几个参数，最早在哪一步就能拦住它？",
    why: "`processCommand` 查得命令定义后立刻调用 `commandCheckArity`。`SET` 的 `arity` 是 `-3`（负数代表至少需要 `|-3| = 3` 项，含命令名）。`SET name` 的 `argc` 只有 2，`2 < 3` 不成立，请求在触碰 `setCommand` 之前就被直接拒绝！",
    src: "process",
    more: "arity",
    goal: "掌握正负 arity 校验边界，并区分『框架层数量校验』与『命令层选项语法校验』",
    activity: "Arity 数量校验与扩展选项双层门禁实验台",
    challenge: "客户端发来 `SET name Alice EX`（共 4 个参数）。它能成功把 Alice 写入数据库吗？",
    variants: [
      "能，4 >= 3 已满足 SET 的最小参数数量，直接写入成功",
      "不能，超过 3 个参数会被 commandCheckArity 当场拒绝",
      "能通过 commandCheckArity 数量关，但进入 setCommand 后会因 EX 缺少过期秒数报语法错误，不会写入"
    ],
    answer: 2,
    reason: "`4 >= 3` 只证明通过了第一道框架级数量检查；进入 `setCommand` 后，`parseExtendedStringArgumentsOrReply` 发现 `EX` 后面没有秒数参数 `next`，返回 `-ERR syntax error` 并中止落库！",
    next: "数量够了、选项语法也合法，写入就一定发生吗？接下来给一个已存在的键加上 `NX` 试试！",
    darkCount: 2
  },
  {
    id: 6,
    title: "命令执行与写入",
    defaultAlias: "NX/XX 条件门禁与字典落库",
    question: "数据库里已有 `name = Bob`，此时执行 `SET name Alice NX` 会覆盖旧值吗？",
    example: "SET name Alice NX",
    tag: "当前 db[0] 中已存在 name = \"Bob\"",
    choices: [
      "不会覆盖，NX 仅在目标键不存在时才允许写入，提前返回空回复",
      "会覆盖，SET 命令无论带什么参数都会无条件覆盖旧值",
      "会覆盖旧值，但 NX 会顺便把该键的过期时间清零"
    ],
    correct: 0,
    hint: "`NX` 是 Not eXists（仅当键不存在时）的缩写。落库函数 `setKey` 被调用前会发生什么检查？",
    why: "`call()` 通过函数指针进入 `setCommand` -> `setGenericCommand`。系统先在当前数据库查找该键，发现 `found` 为真且携带 `OBJ_SET_NX` 标志，立即写回空值 `shared.null`（nil）并 `return`，根本不会调用底层的 `setKey`。",
    src: "generic",
    more: "write",
    goal: "预测 NX/XX/KEEPTTL 对键值与原有 TTL 的精确影响",
    activity: "数据库键值状态与 NX / XX / TTL 写入模拟器",
    challenge: "在一个空数据库上依次执行：`SET lock 1 NX`、`SET lock 2 NX`、`GET lock`。最后一次 `GET` 返回什么？",
    variants: [
      "\"2\" —— 第二次 NX 更新了锁的值",
      "\"1\" —— 第一次创建了键，第二次因键已存在被 NX 拦下未调用 setKey",
      "nil —— 两次 NX 冲突导致该键被自动销毁"
    ],
    answer: 1,
    reason: "第一次 NX 时键不存在，成功调用 `setKey` 写入 `1`；第二次 NX 时 `found == true` 提前返回空值，键保持为 `1`。这一精确断言直接记录在官方 `tests/unit/type/string.tcl` 中。",
    next: "setKey 落库完成且 addReply 压入了 `+OK`，客户端这一刻已经收到 `OK` 了吗？追踪最后一段网络归途！",
    darkCount: 2,
    rumorBranch: "expire"
  },
  {
    id: 7,
    title: "响应返回",
    defaultAlias: "双层输出缓冲与非阻塞续传",
    question: "`setKey` 修改完内存并调用 `addReply(c, shared.ok)` 返回时，客户端已经收到 `OK` 了吗？",
    example: "SET name Alice  -->  +OK\\r\\n",
    tag: "内存落库完成 · 待刷出 Socket",
    choices: [
      "已经收到了，修改数据库字典与网卡发出字节是同一个原子操作",
      "还不一定，addReply 只是把 \"+OK\\r\\n\" 排入客户端输出缓冲区，稍后才由非阻塞连接写出",
      "还没有，客户端必须再额外发一条 SYNC 指令才能拉取回复"
    ],
    correct: 1,
    hint: "对比 `addReply` 和 `connWrite`：哪一个只是把内存字节塞进 `c->buf`，哪一个才是真正的 socket write 系统调用？",
    why: "`addReply` 先将 `+OK\\r\\n` 拷入客户端的 `c->buf`（或回复链表）并登记到 `clients_pending_write` 队列，将内存组织与系统调用解耦。随后在写出阶段才调用 `connWrite` 发送给客户端。",
    src: "reply",
    more: "send",
    goal: "区分输出缓冲区入队与非阻塞 Socket 部分写出的偏移续传机制",
    activity: "输出缓冲区与 TCP 滑动窗口半包续传模拟",
    challenge: "假设网络拥塞，`connWrite` 本次系统调用只成功发出了 `+OK\\r\\n`（5 字节）中的前 2 个字节 `+O`。Redis 接下来怎么处理？",
    variants: [
      "记录已发送偏移 c->sentlen = 2，保留剩余 3 字节待连接下次可写时继续发送",
      "认为命令失败，回滚刚才的 setKey 并重新执行一遍 SET 命令",
      "直接丢弃剩下的 \"K\\r\\n\"，让客户端自己补全协议尾"
    ],
    answer: 0,
    reason: "数据库状态变更早已完成，绝不能重跑写命令！`c->sentlen += *nwritten` 精确记住已写出 2 字节，下次可写事件到来时从 `c->buf + 2` 续传剩余 3 字节即可。",
    next: "恭喜贯通 7 节主线！准备好迎接《奥伯拉丁》式三联因果推演锁死挑战，亲手印刻整条执行链路了吗？",
    darkCount: 1
  }
];

/* Side-Quest Detective Rumors (CodeWilds `?` Rumor Cards + CodeQuest Case Files) */
const RUMOR_BRANCHES = {
  rehash: {
    id: "rehash",
    code: "CASE #01",
    title: "渐进式 Rehash 双表迷局",
    rumorQuestion: "? 如果字典里已有 1,000 万个键，哈希表扩容时为什么不会一次性卡死单线程？",
    scent: "分摊迁移 · empty_visits 空桶防卡死上限",
    parentPart: 4,
    src: "rehash",
    summary: "Redis 字典同时持有 ht[0] 与 ht[1] 两张表。扩容启动后不一次性搬完，而是在后续每次增删改查及后台 serverCron 中顺带调用 dictRehash(d, 1) 搬迁极少量桶，并用 n*10 限制单次跳过的空桶上限。"
  },
  expire: {
    id: "expire",
    code: "CASE #02",
    title: "消失的 Key 与双轨过期驱逐",
    rumorQuestion: "? 键的 EX 过期秒数已经归零，为什么它有时依然躺在内存在吃空间？",
    scent: "惰性删除 × 25% CPU 红线概率抽样",
    parentPart: 6,
    src: "expire",
    summary: "为避免海量定时器拖垮单线程，Redis 采用『读写前 expireIfNeeded 惰性检查 + serverCron 每轮随机抽 20 键的主动概率淘汰』双轨制，严格把后台过期清理限制在 25% CPU 时间以内。"
  }
};

/* Obra Dinn Style Triplet Causal Lock-In Finale (Part 8 Stage 2) */
const TRIPLET_CASES = [
  {
    id: "case_arity",
    command: "SET session:99",
    context: "仅传入 2 个参数（缺少 value），数据库为空",
    correctFunc: "commandCheckArity (server.c)",
    correctOutcome: "未进 setCommand；回写 -ERR wrong number of arguments，db[0] 无变更"
  },
  {
    id: "case_syntax",
    command: "SET session:99 token_xyz EX",
    context: "传入 4 个参数（满足 >=3），但 EX 后漏写秒数",
    correctFunc: "parseExtendedStringArgumentsOrReply (t_string.c)",
    correctOutcome: "过了 Arity 关但在选项解析早退；回写 -ERR syntax error，db[0] 无变更"
  },
  {
    id: "case_nx",
    command: "SET session:99 new_token NX",
    context: "传入 4 个合法参数，但 db[0] 中已存在未过期的 session:99",
    correctFunc: "setGenericCommand (t_string.c)",
    correctOutcome: "过了选项解析但在 NX 门禁早退；回写 $-1 (nil)，保留旧值且不刷 dirty"
  }
];

const TRIPLET_FUNC_OPTIONS = [
  "请选择拦截/终止的精确源码函数…",
  "processMultibulkBuffer (networking.c)",
  "commandCheckArity (server.c)",
  "ACLCheckAllPerm (server.c)",
  "parseExtendedStringArgumentsOrReply (t_string.c)",
  "setGenericCommand (t_string.c)",
  "setKey (db.c)"
];

const TRIPLET_OUTCOME_OPTIONS = [
  "请选择客户端响应与底层状态副作用…",
  "断开 TCP 连接并销毁 client 结构体",
  "未进 setCommand；回写 -ERR wrong number of arguments，db[0] 无变更",
  "过了 Arity 关但在选项解析早退；回写 -ERR syntax error，db[0] 无变更",
  "过了选项解析但在 NX 门禁早退；回写 $-1 (nil)，保留旧值且不刷 dirty",
  "调用 setKey 覆盖旧值并清除原有 TTL，回写 +OK"
];

/* Cognitive Atlas Topology: Z0 Modules, Z1/Z2 Nodes & Scented Edges */
const ATLAS_Z0_MODULES = [
  { id: "m_net", name: "网络与协议层", files: "networking.c / connection.c", loc: "4.2k LOC", span: "col-span-4", heat: "heat-high", status: "三环已就绪 · 主线覆盖", part: 1, desc: "负责非阻塞连接接入、querybuf 字节累积、RESP2/3 协议切片以及 c->buf 双层输出缓冲写出。" },
  { id: "m_ae", name: "事件驱动核心", files: "ae.c / ae_epoll.c", loc: "1.1k LOC", span: "col-span-4", heat: "heat-high", status: "三环已就绪 · 主线覆盖", part: 3, desc: "极简 Reactor 循环：统一调度文件就绪事件（AE_READABLE/WRITABLE）与周期性时间事件（serverCron）。" },
  { id: "m_srv", name: "命令分发与卫兵", files: "server.c / server.h / commands/*.json", loc: "6.8k LOC", span: "col-span-4", heat: "heat-high", status: "三环已就绪 · 含 2 条未探暗流 *", part: 5, desc: "维护 server.commands 元数据字典，串联存在性、Arity、ACL、内存上限、MULTI 入队与 call() 监控包装。" },
  { id: "m_str", name: "字符串与通用写逻辑", files: "t_string.c / object.c", loc: "1.9k LOC", span: "col-span-4", heat: "heat-mid", status: "三环已就绪 · 主线覆盖", part: 6, desc: "承载 SET/GET 族选项状态机、EMBSTR/INT 对象紧凑编码以及 NX/XX 条件门禁。" },
  { id: "m_db", name: "数据库键值与过期引擎", files: "db.c / dict.c / expire.c", loc: "3.9k LOC", span: "col-span-4", heat: "heat-mid", status: "三环已就绪 · 2 条传闻支线 ?", part: 6, desc: "管理 db->dict 与 db->expires 双哈希表、惰性/主动双轨过期淘汰及 dictRehash 渐进式扩容。" },
  { id: "m_persist", name: "持久化迷雾区 (RDB / AOF)", files: "rdb.c / aof.c / bio.c", loc: "5.4k LOC", span: "col-span-2", heat: "heat-fog", status: "三环外 · 迷雾待扩展", part: null, desc: "fork 子进程 Copy-on-Write 快照与 AOF 重写缓冲机制（当前主线三环边界之外，按需准备）。" },
  { id: "m_cluster", name: "复制与集群迷雾区", files: "replication.c / cluster.c / sentinel.c", loc: "9.1k LOC", span: "col-span-2", heat: "heat-fog", status: "三环外 · 迷雾待扩展", part: null, desc: "主从 PSYNC 复制流、16384 哈希槽路由与 Gossip 故障转移（当前主线三环边界之外）。" }
];

const ATLAS_INITIAL_NODES = [
  { id: "n1", kind: "main", part: 1, x: 14, y: 20, sym: "createClient → read", file: "networking.c", src: "connection" },
  { id: "n2", kind: "main", part: 2, x: 39, y: 19, sym: "processMultibulkBuffer", file: "networking.c", src: "argv" },
  { id: "n3", kind: "main", part: 3, x: 64, y: 20, sym: "aeProcessEvents / Poll", file: "ae.c", src: "event" },
  { id: "f_persist", kind: "fog", x: 88, y: 20, title: "迷雾边界 · RDB / AOF", sym: "call() → propagate (待扩展)", src: "call" },
  { id: "n4", kind: "main", part: 4, x: 16, y: 51, sym: "lookupCommandLogic", file: "server.c", src: "lookup" },
  { id: "n5", kind: "main", part: 5, x: 43, y: 49, sym: "processCommand · Arity", file: "server.c", src: "process" },
  { id: "n6", kind: "main", part: 6, x: 69, y: 48, sym: "setCommand → setKey", file: "t_string.c / db.c", src: "generic" },
  { id: "n7", kind: "main", part: 7, x: 89, y: 76, sym: "addReply → connWrite", file: "networking.c", src: "add" },
  /* CodeWilds `?` Rumor Frontier Nodes */
  { id: "r_rehash", kind: "rumor", branch: "rehash", parentPart: 4, x: 15, y: 83, title: "? 千万级字典扩容为何不卡死", sym: "dictRehash · dict.c", src: "rehash" },
  { id: "r_acl", kind: "rumor", darkOf: 5, parentPart: 5, x: 40, y: 83, title: "? 暗流：ACL 权限与事务入队", sym: "ACLCheckAllPerm · server.c", src: "acl" },
  { id: "r_expire", kind: "rumor", branch: "expire", parentPart: 6, x: 65, y: 83, title: "? 过期 Key 为何不立即释放", sym: "activeExpireCycle · expire.c", src: "expire" }
];

const ATLAS_EDGES = [
  { from: "n1", to: "n2", scent: "追加 querybuf 字节流", flow: "control" },
  { from: "n3", to: "n1", scent: "AE_READABLE 唤醒回调", flow: "control" },
  { from: "n2", to: "n4", scent: "切出 argv[0] 命令名", flow: "data" },
  { from: "n4", to: "n5", scent: "O(1) 返回 proc + arity", flow: "data" },
  { from: "n5", to: "n6", scent: "argc >= 3 放行 → call()", flow: "control" },
  { from: "n6", to: "n7", scent: "落库成功 → shared.ok", flow: "control" },
  { from: "n4", to: "r_rehash", scent: "? 哈希表扩容暗流", flow: "rumor" },
  { from: "n5", to: "r_acl", scent: "* 2 条前置拦截暗流", flow: "rumor" },
  { from: "n6", to: "r_expire", scent: "? TTL 惰性与抽样驱逐", flow: "rumor" },
  { from: "n6", to: "f_persist", scent: "三环边界 · dirty 写扩散", flow: "fog" }
];
