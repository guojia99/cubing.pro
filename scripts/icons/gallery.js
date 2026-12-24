(() => {
  const D = JSON.parse(document.getElementById("icon-data").textContent);
  const $ = (id) => document.getElementById(id),
    by = Object.fromEntries(D.list.map((a) => [a.id, a])),
    esc = (s) =>
      String(s)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
  const groupOrder = [
    "main",
    "wca",
    "study",
    "comp",
    "metric",
    "social",
    "admin",
    "tool",
    "file",
    "media",
    "nav",
    "edit",
    "state",
    "other",
    "modes",
    "relay",
    "puzzle",
  ];
  const groupIcon = [
    "apps",
    "event-333",
    "book",
    "trophy",
    "stats",
    "people",
    "dashboard",
    "tools",
    "folder",
    "timer",
    "compass",
    "pencil",
    "info",
    "event-minx",
    "blind",
    "swap",
    "dices",
  ];
  const colorSeq = ["b", "g", "r", "y", "b", "g", "o", "r", "b", "g", "r", "y", "b", "g", "o", "r", "b"];
  const allGroups = {
    all: "全部图标",
    selected: "已选图标",
    ...Object.fromEntries(groupOrder.map((g) => [g, D.groups[g]])),
  };
  const info = Object.fromEntries(
    D.list.map((it) => [it.id, { route: [], imp: [], code: [], nav: [], file: [], symbol: [] }]),
  );
  D.routes.forEach((r) => info[r.icon].route.push(r));
  D.refs.forEach((r) => {
    info[r.icon].file.push(r.file);
    if (!info[r.icon].imp.includes(r.name)) info[r.icon].imp.push(r.name);
  });
  for (const [c, id] of Object.entries(D.events)) info[id].code.push(c);
  for (const [c, id] of Object.entries(D.nav)) info[id].nav.push(c);
  for (const [c, id] of Object.entries(D.glyphs)) info[id].symbol.push(c);
  for (const [file, special] of Object.entries(D.custom))
    for (const [key, id] of Object.entries(special)) {
      const ix = info[id];
      if (!ix.file.includes(file)) ix.file.push(file);
      if (!ix.imp.includes(key)) ix.imp.push(key);
    }
  const normalize = (s) => s.toLowerCase().replace(/[\s_\-×]+/g, "");
  for (const it of D.list)
    it.search = normalize(
      [
        it.label,
        it.id,
        it.keywords,
        D.groups[it.group],
        ...info[it.id].route.flatMap((r) => [r.name, r.path, r.id]),
        ...info[it.id].imp,
        ...info[it.id].code,
        ...info[it.id].nav,
        ...info[it.id].symbol,
        ...info[it.id].file,
      ].join("|"),
    );
  let tab = "library",
    group = "all",
    size = 48,
    mode = "color",
    dark = false,
    current = "",
    picked = new Set(),
    mapType = "routes",
    timer;
  try {
    picked = new Set((JSON.parse(localStorage.getItem("cp.pixel.pick.v1")) || []).filter(isIcon));
    dark = localStorage.getItem("cp.pixel.theme") === "dark";
  } catch {
    /* Local files can have storage disabled. */
  }
  function isIcon(id) {
    return typeof id === "string" && Object.hasOwn(by, id);
  }
  function saveSelection() {
    try {
      localStorage.setItem("cp.pixel.pick.v1", JSON.stringify([...picked]));
    } catch {
      notify("浏览器未能保存，请导出清单备份");
    }
  }
  $("import-file").onchange = async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    try {
      const entries = JSON.parse(await file.text());
      if (!Array.isArray(entries)) throw new Error();
      const ids = entries.map((item) => item?.id).filter(isIcon);
      if (!ids.length) return notify("清单内没有可识别的图标");
      const before = picked.size;
      ids.forEach((id) => picked.add(id));
      go("selected");
      notify(`已新增 ${picked.size - before} 枚，忽略 ${entries.length - ids.length} 个无效条目`);
      saveSelection();
    } catch {
      notify("无法读取，请使用图标库导出的 JSON 清单");
    }
  };
  $("logo").onclick = () => {
    const palette = ["#F23736", "#00AE63", "#1C60E9", "#FFCA08", "#1C60E9", "#FF7418"];
    for (const letter of "cubing") {
      const index = Math.floor(Math.random() * palette.length);
      document.documentElement.style.setProperty(`--cp-${letter}`, palette.splice(index, 1)[0]);
    }
  };
  const theme = () => (dark ? "dark" : "light");
  function svg(id, n = 24, variant = mode === "mono" ? "mono" : theme(), label = false, force) {
    let it = by[id],
      small = it.compact && (force ?? [16, 32].includes(n)),
      dim = small ? 16 : 24,
      pal = variant === "dark" ? D.night : D.colors;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" ${label ? 'role="img" aria-label="' + esc(it.label) + '"' : 'aria-hidden="true"'}>${Object.entries(
      small ? it.compact : it.data,
    )
      .map(
        ([k, d]) =>
          `<path fill="${variant === "mono" ? "currentColor" : pal[k]}"${variant === "mono" ? ` fill-opacity="${D.opacity[k]}"` : ""} d="${d}"/>`,
      )
      .join("")}</svg>`;
  }
  const ui = (id, n = 18) => svg(id, n, theme());
  const count = (g) =>
    g === "all"
      ? D.list.length
      : g === "selected"
        ? picked.size
        : D.list.filter((it) => it.group === g).length;
  function side() {
    let s = "";
    for (let [g, l] of Object.entries(allGroups)) {
      let i = groupOrder.indexOf(g);
      if (i === 0 || i === 8 || i === 13)
        s += `<h3>${i === 0 ? "核心功能" : i === 8 ? "通用组件" : "拓展项目"}</h3>`;
      s += `<button data-g="${g}" aria-pressed="${group === g}">${ui(g === "all" ? "apps" : g === "selected" ? "star" : groupIcon[i], 16)}${l}<span class="num">${count(g)}</span></button>`;
    }
    $("side").innerHTML = s;
    $("mobile").innerHTML = Object.entries(allGroups)
      .map(([g, t]) => `<option value="${g}">${t} · ${count(g)}</option>`)
      .join("");
    $("mobile").value = group;
    $("review-top").innerHTML = ui("star", 16) + "已选 " + picked.size;
    $("review-top").setAttribute("aria-pressed", group === "selected");
  }
  function renderChrome() {
    document.documentElement.toggleAttribute("data-dark", dark);
    $("theme").innerHTML = ui(dark ? "sun" : "moon", 20);
    $("theme").setAttribute("aria-label", dark ? "切换至浅色" : "切换至深色");
    $("theme").title = $("theme").ariaLabel;
    $("find").innerHTML = ui("search", 19);
    $("main").classList.toggle("nomenu", tab !== "library");
    $("bar").hidden = tab === "demo";
    $("side").hidden = $("size").hidden = $("mobile").hidden = $("review-top").hidden = tab !== "library";
    $("mapfilter").hidden = tab !== "map";
    $("query").placeholder =
      tab === "map" ? "搜索路由、项目编号、文件名或图标名" : "搜索图标、页面、项目编号或组件名";
    for (const b of $("topnav").children) b.setAttribute("aria-pressed", b.dataset.tab === tab);
    for (const b of $("modes").children) b.setAttribute("aria-pressed", b.dataset.mode === mode);
    $("size").innerHTML = [16, 24, 32, 48, 72]
      .map(
        (n) =>
          `<button data-size="${n}" title="${n} px" aria-label="${n} 像素" aria-pressed="${n === size}">${n}</button>`,
      )
      .join("");
    side();
  }
  function empty() {
    return `<div class="empty">${ui("empty", 48)}<b>${group === "selected" && !picked.size && tab === "library" ? "尚未选择图标" : "没有匹配的图标"}</b><p>${group === "selected" && !picked.size && tab === "library" ? "打开任意图标，点「加入已选」即可收藏。" : "试试其他名称、页面路径或项目编号。"}</p><button class="btn" data-act="reset">${tab === "library" ? "浏览全部图标" : "清除搜索"}</button></div>`;
  }
  function render() {
    let q = normalize($("query").value.trim());
    $("tray").hidden = true;
    if (tab === "demo") {
      demo();
      return;
    }
    if (tab === "map") {
      mapping(q);
      return;
    }
    let items = D.list.filter(
      (it) =>
        (group === "all" || (group === "selected" ? picked.has(it.id) : it.group === group)) &&
        it.search.includes(q),
    );
    let s = "";
    if (group === "selected") {
      $("tray").hidden = false;
      $("tray").innerHTML = `<b>已选 ${picked.size} 枚</b><div class="row">
          <button class="btn" data-act="import">${ui("upload", 16)}导入清单</button>
          <button class="btn" data-act="list" ${picked.size ? "" : "disabled"}>${ui("download", 16)}导出清单</button>
          <button class="btn primary" data-act="sprite" ${picked.size ? "" : "disabled"}>导出 SVG 集合</button>
        </div>`;
    }
    for (const g of groupOrder) {
      let arr = items.filter((i) => i.group === g);
      if (!arr.length) continue;
      let first = s === "";
      s += `<section class="section"><div class="head row"><h2><i style="background:${D.colors[colorSeq[groupOrder.indexOf(g)]]}"></i>${D.groups[g]}<span class="num">${arr.length}</span></h2>${first ? `<span class="smallnote">${q ? `共找到 ${items.length} 枚` : `${size} px &nbsp; · &nbsp; 点击图标查看详情`}</span>` : ""}</div><div class="tiles" style="--n:${size}px">${arr.map((it) => `<button data-icon="${it.id}" class="tile${picked.has(it.id) ? " picked" : ""}" title="${it.label} · ${it.id}">${svg(it.id, size)}<span>${it.label}</span>${picked.has(it.id) ? '<i class="pin">' + ui("checked", 16) + "</i>" : ""}</button>`).join("")}</div></section>`;
    }
    $("content").innerHTML = s || empty();
  }
  const maps = {
    routes: ["页面路由", D.routes.map((r) => [r.name, r.path, r.icon, r.id])],
    menu: [
      "主导航与子菜单",
      [
        ...Object.entries(D.nav).map(([k, v]) => [by[v].label, k, v]),
        ...D.menuLinks.map((r) => [by[r.icon].label, r.path, r.icon, r.key]),
      ],
    ],
    events: ["项目编号", Object.entries(D.events).map(([k, v]) => [k, by[v].label, v])],
    imports: [
      "旧图标名称",
      Object.entries(D.imports)
        .sort()
        .map(([k, v]) => [k, D.refs.find((r) => r.name === k)?.lib || "", v]),
    ],
    files: ["按使用位置", D.refs.map((r) => [r.name, r.file, r.icon])],
    symbols: ["界面符号", Object.entries(D.glyphs).map(([k, v]) => [k, by[v].label, v])],
    inline: [
      "特殊用法",
      Object.entries(D.custom).flatMap(([f, m]) => Object.entries(m).map(([k, v]) => [k, f, v])),
    ],
  };
  $("mapfilter").innerHTML = Object.entries(maps)
    .map(([k, [t, a]]) => `<option value="${k}">${t} · ${a.length}</option>`)
    .join("");
  function mapping(q) {
    const [t, a] = maps[mapType],
      matched = a.filter((v) => normalize([...v, by[v[2]].label].join("|")).includes(q));
    $("content").innerHTML =
      `<div class="head row"><h2>${t}<span class="num">${matched.length} / ${a.length}</span></h2><button class="btn" data-act="mapping">${ui("download", 16)}导出全站对照表</button></div><p class="attention">${mapType === "events" ? `前端字库包含 ${D.summ.eventClasses} 个编号。另含兼容写法和历史项目，共用 ${D.summ.eventIcons} 枚图标。` : mapType === "imports" ? "这里列出通用对应关系。同一组件在不同位置可能承担不同功能，具体建议见「按使用位置」。" : mapType === "files" ? `按 ${D.summ.sourceFiles} 个源文件中的导入项整理，已包含首页快捷入口和赛事页的特殊用法。` : "点击任意一行，可查看建议使用的图标和下载选项。"}</p>` +
      (matched.length
        ? `<div class="table"><div class="mapline tabletitle"><span></span><span>${mapType === "routes" ? "页面" : "来源"}</span><span class="note">${mapType === "routes" ? "路径" : "使用位置或说明"}</span><span class="iname">图标 ID</span></div>${matched.map(([key, h, id]) => `<button class="mapline" data-icon="${id}">${svg(id, 24)}<span>${esc(key)}</span><span class="note">${esc(h)}</span><code class="iname">${id}</code></button>`).join("")}</div>`
        : empty());
  }
  function demo() {
    const demoBtn = (id, label, n = 20) => `<button data-icon="${id}">${svg(id, n)}${label}</button>`;
    const demoTimes = [
      ["event-333", "三阶", "8.34", "9.62", "gold"],
      ["event-222", "二阶", "2.08", "2.56", "silver"],
      ["event-333oh", "单手", "14.86", "16.25", "bronze"],
      ["event-pyram", "金字塔", "3.05", "3.68", "award"],
      ["event-minx", "五魔方", "52.48", "55.91", "record"],
    ];
    $("content").innerHTML =
      `<div class="intro row"><h1>应用示例</h1><p>示例成绩仅供排版参考。点击任一图标查看原图。</p></div><div class="sample"><div class="sample-nav"><div class="logo">${document.querySelector(".top .logo").innerHTML}</div>${[
        ["home", "首页"],
        ["book", "公式库"],
        ["trophy", "群赛"],
        ["stats", "WCA"],
        ["tools", "工具"],
        ["apps", "更多"],
        ["bell", ""],
        ["user", ""],
      ]
        .map(
          ([id, t]) =>
            `<button data-icon="${id}" class="${id === "home" ? "mark" : ""}" aria-label="${t || by[id].label}">${svg(id, 24)}${t}</button>`,
        )
        .join("")}</div><div class="sample-body"><h3>常用练习</h3><div class="shortcuts">${[
        ["two-solver", "二阶求解", "打乱求解与复盘"],
        ["f2l", "F2L 求解", "练习前两层配对"],
        ["fr", "FR 练习", "识别软降形态"],
        ["one-look", "一眼预判", "练习二阶预判"],
      ]
        .map(
          ([id, title, sub]) =>
            `<button class="quick" data-icon="${id}">${svg(id, 36)}<span><b>${title}</b><small>${sub}</small></span></button>`,
        )
        .join(
          "",
        )}</div><div class="demo-grid"><div class="bordered"><div class="match-top row"><h3>${demoBtn("podium", "本周群赛", 24)}</h3>${demoBtn("filter", "筛选", 16)}</div><div class="match tabletitle"><span>项目</span><span>单次</span><span>平均</span><span>荣誉</span></div>${demoTimes.map(([id, t, s, a, m]) => `<div class="match">${demoBtn(id, t, 16)}<span>${s}</span><span>${a}</span><button class="badge" data-icon="${m}" aria-label="${by[m].label}">${svg(m, 24)}</button></div>`).join("")}</div><div class="bordered"><div class="match-top row"><h3>${demoBtn("timer", "自由计时", 24)}</h3>${demoBtn("scramble", "打乱", 18)}</div><div class="time"><small>三阶魔方</small><strong>09.62</strong><code>R U R' U' &nbsp; F2 D L2</code></div><div class="playbar">${["undo", "skip-prev", "play-circle", "skip-next", "history"].map((id) => `<button data-icon="${id}" aria-label="${by[id].label}">${svg(id, id === "play-circle" ? 38 : 22)}</button>`).join("")}</div></div></div><div class="row sample-bottom"><h3>主办工作台</h3>${[
        ["create-event", "创建比赛"],
        ["approval", "群赛审批"],
        ["result-entry", "成绩录入"],
        ["team", "主办团队"],
        ["megaphone", "公告"],
        ["monitor", "服务监控"],
      ]
        .map(([id, t]) => demoBtn(id, t, 22))
        .join("")}</div></div></div>`;
  }
  function exportMode() {
    return mode === "mono" ? "mono" : theme();
  }
  function previewSize() {
    return tab === "library" ? size : 24;
  }
  function compact(id) {
    return Boolean(by[id].compact && [16, 32].includes(previewSize()));
  }
  function reactTag(id) {
    return `<PixelIcon name="${id}" size={${previewSize()}} mode="${exportMode()}" />`;
  }
  function setHash(id) {
    if (location.hash.slice(1) === id) return;
    const url = new URL(location.href);
    url.hash = id;
    try {
      history.replaceState(null, "", url);
    } catch {
      /* Some local file viewers disable history changes. */
    }
  }
  function openIcon(id) {
    if (!isIcon(id)) return;
    current = id;
    setHash(id);
    const icon = by[id];
    const meta = info[id];
    const small = compact(id);
    const selected = picked.has(id);
    const rows = [
      ["分类", D.groups[icon.group]],
      ["所在页面", meta.route.map((r) => r.name).join("、")],
      ["项目编号", meta.code.join(" · ")],
      ["原组件", meta.imp.join(" · ")],
      ["网格", icon.compact ? "24 × 24 及独立 16 × 16 小图" : "24 × 24"],
      [
        "导出版本",
        `${mode === "mono" ? "单色" : dark ? "深色" : "浅色"} · ${small ? "16 px 小图" : "24 px 标准图"}`,
      ],
    ];
    const preview = ["light", "dark"]
      .map(
        (variant) =>
          `<div class="stage ${variant}">${svg(id, small ? 112 : 120, mode === "mono" ? "mono" : variant, false, small)}</div>`,
      )
      .join("");
    const samples = [16, 20, 24, 32, 48].map((n) => `<div>${svg(id, n)}<span>${n} px</span></div>`).join("");
    const dialog = $("detail");
    dialog.innerHTML = `
      <div class="modalhead row">
        <div><h2 id="dialogTitle">${esc(icon.label)}</h2><code>${id}</code></div>
        <div class="row">
          <button class="close" data-act="link" aria-label="复制图标链接" title="复制图标链接">${ui("link", 18)}</button>
          <button class="close" data-act="close" aria-label="关闭详情" autofocus>${ui("close", 18)}</button>
        </div>
      </div>
      <div class="preview">${preview}</div>
      <div class="examples">${samples}</div>
      <div class="details">${rows
        .filter(([, value]) => value)
        .map(([label, value]) => `<div>${label}</div><div>${esc(value)}</div>`)
        .join("")}</div>
      <div class="snippet">
        <code>${esc(reactTag(id))}</code>
        <button data-act="react" title="包含组件导入语句">${ui("copy", 16)}复制 React</button>
      </div>
      <div class="actions">
        <button class="btn ${selected ? "yes" : ""}" data-act="pick" aria-pressed="${selected}">${ui(selected ? "checked" : "star", 17)}${selected ? "移出已选" : "加入已选"}</button>
        <button class="btn" data-act="copy">${ui("copy", 16)}复制 SVG</button>
        <button class="btn primary" data-act="download">下载 SVG</button>
      </div>
      <textarea aria-label="可复制内容" class="fallback" hidden readonly></textarea>
      <div role="status" class="toast" id="dialogtoast" hidden></div>`;
    if (!dialog.open) {
      dialog.showModal();
      dialog.scrollTop = 0;
    }
  }
  function readHash() {
    const id = location.hash.slice(1);
    if (isIcon(id)) openIcon(id);
    else if ($("detail").open) $("detail").close();
  }
  window.addEventListener("hashchange", readHash);
  $("detail").addEventListener("close", () => {
    if (location.hash.slice(1) === current) setHash("");
    current = "";
  });
  function notify(s) {
    let el = $("detail").open ? $("dialogtoast") : $("toast");
    clearTimeout(timer);
    el.hidden = false;
    el.textContent = s;
    timer = setTimeout(() => (el.hidden = true), 1800);
  }
  function download(body, type, filename) {
    let a = document.createElement("a");
    const u = URL.createObjectURL(new Blob([body], { type }));
    a.href = u;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 3000);
  }
  function vector(id) {
    const small = compact(id);
    return svg(id, small ? 16 : 24, exportMode(), true, small);
  }
  function go(g) {
    group = g;
    $("query").value = "";
    side();
    render();
    window.scrollTo(0, 0);
  }
  async function act(a) {
    if (a === "close") $("detail").close();
    if (a === "pick") {
      if (picked.has(current)) picked.delete(current);
      else picked.add(current);
      side();
      render();
      openIcon(current);
      saveSelection();
      $("detail").querySelector("[data-act=pick]").focus({ preventScroll: true });
    }
    if (a === "reset") go("all");
    if (a === "import") $("import-file").click();
    if (a === "mapping") {
      const { routes, nav, menuLinks, events, imports, custom, refs: sourceFiles, glyphs: symbols } = D;
      download(
        JSON.stringify({ routes, nav, menuLinks, events, imports, custom, sourceFiles, symbols }, null, 2),
        "application/json",
        "cubingpro-mapping.json",
      );
    }
    if (["copy", "react", "link"].includes(a)) {
      const format = { copy: " SVG", react: " React 代码", link: "图标链接" }[a];
      const url = new URL(location.href);
      url.hash = current;
      const text =
        a === "link"
          ? url.href
          : a === "react"
            ? 'import { PixelIcon } from "@/components/PixelIcon";\n\n' + reactTag(current)
            : vector(current);
      try {
        await navigator.clipboard.writeText(text);
        notify("已复制" + format);
      } catch {
        const box = $("detail").querySelector("textarea");
        box.value = text;
        box.hidden = false;
        box.focus();
        box.select();
        notify("请复制选中的" + format);
      }
    }
    if (a === "download") {
      download(
        vector(current),
        "image/svg+xml",
        `${current}-${exportMode()}${compact(current) ? "-16" : ""}.svg`,
      );
    }
    if (a === "list") {
      const selection = [...picked].map((id) => ({
        id,
        name: by[id].label,
        group: D.groups[by[id].group],
        routes: info[id].route.map((r) => r.path),
        events: info[id].code,
      }));
      download(JSON.stringify(selection, null, 2), "application/json", "cubingpro-selection.json");
    }
    if (a === "sprite") {
      let symbols = [...picked].map((id) => {
        const s = vector(id),
          n = compact(id) ? 16 : 24;
        return `<symbol id="cp-${id}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges">${s.slice(s.indexOf(">") + 1, -6)}</symbol>`;
      });
      download(
        '<svg xmlns="http://www.w3.org/2000/svg">' + symbols.join("") + "</svg>",
        "image/svg+xml",
        "cubingpro-selection.svg",
      );
    }
  }
  $("theme").onclick = () => {
    dark = !dark;
    try {
      localStorage.setItem("cp.pixel.theme", theme());
    } catch {
      /* Theme remains active for this tab. */
    }
    renderChrome();
    render();
  };
  $("query").oninput = () => {
    render();
    window.scrollTo(0, 0);
  };
  $("mobile").onchange = (e) => go(e.target.value);
  $("mapfilter").onchange = (e) => {
    mapType = e.target.value;
    $("query").value = "";
    render();
    window.scrollTo(0, 0);
  };
  $("review-top").onclick = () => go(group === "selected" ? "all" : "selected");
  document.addEventListener("click", (e) => {
    let b = e.target.closest("button");
    if (!b) return;
    let d = b.dataset;
    if (d.tab) {
      tab = d.tab;
      $("query").value = "";
      renderChrome();
      render();
      window.scrollTo(0, 0);
    }
    if (d.g) go(d.g);
    if (d.mode) {
      mode = d.mode;
      renderChrome();
      render();
    }
    if (d.size) {
      size = +d.size;
      renderChrome();
      render();
    }
    if (d.icon) openIcon(d.icon);
    if (d.act) act(d.act);
  });
  $("detail").addEventListener("click", (e) => {
    let r = $("detail").getBoundingClientRect();
    if (
      e.target === $("detail") &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      $("detail").close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !$("detail").open && tab !== "demo" && document.activeElement !== $("query")) {
      e.preventDefault();
      $("query").focus();
    }
  });
  renderChrome();
  render();
  readHash();
})();
