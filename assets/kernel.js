/* Optimized kernels page: renders window.FDE_DATA.kernels (projects/kernels/kernels.json
 * + projects/kernels/results.json, built by scripts/build_data.py).
 *
 *   kernel.html                      all kernels, grouped by category
 *   kernel.html?c=<category>         one category
 *   kernel.html?m=<slug>,<slug>      kernels used by any of these project pages
 *   &p=<platform>&s=<Prefill|Decode|Both>&q=<text>   further filters
 *   kernel.html#k-<id>               jump to one kernel
 *
 * A kernel shared by several models is one card; its results table lists the
 * before -> after measurements of every model that uses it.
 */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function rich(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>"); }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? u : null; }
  function uniq(arr) { return arr.filter(function (v, i) { return v && arr.indexOf(v) === i; }); }

  $("#theme-toggle").addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("fde-theme", root.dataset.theme); } catch (e) {}
  });

  var DATA = window.FDE_DATA;
  var main = $("#main");
  if (!DATA || !Array.isArray(DATA.kernels) || !DATA.kernels.length) {
    main.innerHTML = '<p class="empty">No kernel data found. Fill <code>projects/kernels/kernels.json</code> and run ' +
      '<code>python3 scripts/build_data.py</code>. <a href="index.html">Back to overview</a></p>';
    return;
  }
  $("#updated").textContent = "Data: " + DATA.source + " · updated " + DATA.sourceModified;

  var K = DATA.kernels, deps = DATA.deployments;
  var customers = uniq(deps.map(function (d) { return d.project; }));
  function slot(customer) { return "var(--series-" + ((customers.indexOf(customer) % 8) + 1) + ")"; }
  /* a model is identified by its project page slug (or its position when it has no page) */
  function keyOf(d, i) { return d.page || "d" + i; }
  var models = deps.map(function (d, i) { return { key: keyOf(d, i), customer: d.project, projectName: d.projectName, model: d.model, page: d.page }; });
  function modelKey(u) {
    for (var i = 0; i < models.length; i++) if (models[i].projectName === u.projectName && models[i].model === u.model) return models[i].key;
    return "";
  }
  K.forEach(function (k) { k.keys = k.uses.map(modelKey); });
  var categories = uniq(K.map(function (k) { return k.category; }));
  var platforms = uniq(K.map(function (k) { return k.platform; })).sort();
  var STAGES = ["Prefill", "Decode", "Both"];

  /* ---------- state (kept in the URL so a filtered view can be shared) ---------- */
  var q0 = new URLSearchParams(location.search);
  var state = {
    cat: categories.indexOf(q0.get("c")) !== -1 ? q0.get("c") : "",
    models: (q0.get("m") || "").split(",").filter(function (m) { return models.some(function (x) { return x.key === m; }); }),
    platform: platforms.indexOf(q0.get("p")) !== -1 ? q0.get("p") : "",
    stage: STAGES.indexOf(q0.get("s")) !== -1 ? q0.get("s") : "",
    q: q0.get("q") || ""
  };
  function syncUrl() {
    var p = new URLSearchParams();
    if (state.cat) p.set("c", state.cat);
    if (state.models.length) p.set("m", state.models.join(","));
    if (state.platform) p.set("p", state.platform);
    if (state.stage) p.set("s", state.stage);
    if (state.q) p.set("q", state.q);
    var qs = p.toString();
    try { history.replaceState(null, "", "kernel.html" + (qs ? "?" + qs : "") + location.hash); } catch (e) {}
  }

  /* a Both kernel answers a Prefill or a Decode query too */
  function stageOk(k, s) { return !s || k.stage === s || (s !== "Both" && k.stage === "Both"); }
  function match(k, skip) {
    if (skip !== "cat" && state.cat && k.category !== state.cat) return false;
    if (skip !== "models" && state.models.length && !k.keys.some(function (x) { return state.models.indexOf(x) !== -1; })) return false;
    if (state.platform && k.platform !== state.platform) return false;
    if (!stageOk(k, state.stage)) return false;
    if (state.q) {
      var hay = [k.category, k.name, k.platform, k.stage, k.summary, k.note, k.limitation.join(" ")]
        .concat(k.uses.map(function (u) { return u.customer + " " + u.projectName + " " + u.model; }))
        .concat(k.sources.map(function (s) { return s.label; })).join(" ").toLowerCase();
      var terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
    }
    return true;
  }

  /* ---------- formatting ---------- */
  function num(v, unit) {
    if (v == null) return '<span class="muted" title="Not reported by the source">—</span>';
    var s = typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 3 }) : String(v);
    return esc(s) + (unit ? '<span class="unit"> ' + esc(unit) + "</span>" : "");
  }
  /* change badge: arrow + signed % + word; colour only reinforces (same as perf pages) */
  function delta(p, better) {
    if (p == null || isNaN(p)) return '<span class="muted">—</span>';
    var flat = Math.abs(p) < 0.5;
    var good = flat ? null : (better === "higher" ? p > 0 : p < 0);
    var cls = flat ? "flat" : good ? "good" : "bad";
    var arrow = flat ? "≈" : p < 0 ? "▼" : "▲";
    var word = flat ? "flat" : good ? "better" : "worse";
    return '<span class="delta ' + cls + '" title="' + word + '"><span aria-hidden="true">' + arrow + "</span> " +
      (p > 0 ? "+" : p < 0 ? "−" : "") + Math.abs(p).toFixed(1) + "% " + word + "</span>";
  }
  function change(r) {
    var p = r.change_pct;
    var computed = false;
    if (p == null && typeof r.before === "number" && typeof r.after === "number" && r.before) {
      p = (r.after / r.before - 1) * 100; computed = true;
    }
    return delta(p, r.better) + (computed ? "" : p != null ? ' <span class="muted" title="Percentage as stated by the source">stated</span>' : "");
  }
  function modelChip(u, selected) {
    var inner = '<i class="swatch" style="background:' + slot(u.customer) + '"></i>' + esc(u.model) +
      ' <span class="muted">' + esc(u.projectName) + "</span>";
    var cls = "kmodel" + (selected ? " sel" : "");
    return u.page ? '<a class="' + cls + '" href="project.html?p=' + encodeURIComponent(u.page) + '" title="Open the project page">' + inner + "</a>"
                  : '<span class="' + cls + '">' + inner + "</span>";
  }
  function srcChip(s, open) {
    var u = safeUrl(s.url);
    return u ? '<a class="src-chip' + (open ? " open" : "") + '" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(s.label) + "</a>" : "";
  }

  /* ---------- one kernel ---------- */
  function resultsHtml(k) {
    var rows = "", any = false;
    k.uses.forEach(function (u) {
      var key = modelKey(u);
      var mine = k.results.filter(function (r) { return r.projectName === u.projectName && r.model === u.model; });
      var dim = state.models.length && state.models.indexOf(key) === -1 ? " dim" : "";
      var head = '<th scope="row" class="kres-model"' + (mine.length > 1 ? ' rowspan="' + mine.length + '"' : "") + ">" +
        '<i class="swatch" style="background:' + slot(u.customer) + '"></i> ' + esc(u.model) + '<span class="muted">' + esc(u.projectName) + "</span></th>";
      if (!mine.length) {
        rows += '<tr class="first-of-model' + dim + '">' + head + '<td colspan="5" class="nores">No measurement published for this model.</td></tr>';
        return;
      }
      any = true;
      mine.forEach(function (r, i) {
        rows += '<tr class="' + (i === 0 ? "first-of-model" : "") + dim + '">' + (i === 0 ? head : "") +
          '<td><span class="metric">' + rich(r.metric || "") + "</span> " +
            (r.scope ? '<span class="kbadge">' + esc(r.scope === "kernel" ? "kernel-level" : r.scope) + "</span> " : "") +
            (r.status === "open" ? '<span class="kbadge open" title="From a pull request that is not merged yet">open PR</span>' : "") +
            (r.conditions ? '<span class="cond">' + rich(r.conditions) + "</span>" : "") + "</td>" +
          '<td class="num">' + num(r.before, r.unit) + "</td>" +
          '<td class="num">' + num(r.after, r.unit) + "</td>" +
          '<td class="num">' + change(r) + "</td>" +
          "<td>" + (r.source ? srcChip({ url: r.source, label: r.sourceLabel || "source" }, r.status === "open") : "") + "</td></tr>";
      });
    });
    if (!any && !k.note) return '<p class="knote">No before → after measurement is published in the sources for this kernel.</p>';
    return '<p class="ksub">Optimization results (before → after)' + (k.uses.length > 1 ? " · all " + k.uses.length + " models" : "") + "</p>" +
      (any ? '<div class="table-scroll"><table class="perf-table kres"><thead><tr><th scope="col">Model</th><th scope="col">Measurement</th>' +
        '<th scope="col" class="num">Before</th><th scope="col" class="num">After</th><th scope="col" class="num">Change</th><th scope="col">Source</th></tr></thead>' +
        "<tbody>" + rows + "</tbody></table></div>" : "") +
      (k.note ? '<p class="knote">' + rich(k.note) + "</p>" : "");
  }

  function cardHtml(k) {
    var shared = k.uses.length > 1;
    return '<article class="kcard" id="k-' + esc(k.id) + '">' +
      '<div class="kcard-head">' +
        (k.stage ? '<span class="kbadge" title="Used for prefill, decode or both">' + esc(k.stage === "Both" ? "Prefill + Decode" : k.stage) + "</span>" : "") +
        (k.platform ? '<span class="platform">' + esc(k.platform) + "</span>" : "") +
        (shared ? '<span class="kbadge shared">Shared by ' + k.uses.length + " models</span>" : "") +
      "</div>" +
      "<h4>" + rich(k.name) + "</h4>" +
      (k.summary ? '<p class="ksummary">' + rich(k.summary) + "</p>" : "") +
      '<div class="kused"><span class="kused-label">Used by</span>' +
        (k.uses.length ? k.uses.map(function (u) { return modelChip(u, state.models.indexOf(modelKey(u)) !== -1); }).join("")
                       : '<span class="muted">no model ticked in the tracker</span>') + "</div>" +
      resultsHtml(k) +
      (k.limitation.length ? '<details class="kmore"><summary>Limitations and conditions (' + k.limitation.length + ")</summary><ul>" +
        k.limitation.map(function (l) { return "<li>" + rich(l) + "</li>"; }).join("") + "</ul></details>" : "") +
      (k.sources.length ? '<div class="ksources"><span class="kused-label">Sources</span>' + k.sources.map(function (s) { return srcChip(s); }).join("") + "</div>" : "") +
      "</article>";
  }

  /* ---------- page ---------- */
  function option(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") + ">" + esc(label) + "</option>"; }

  function render() {
    var shown = K.filter(function (k) { return match(k); });
    var catPool = K.filter(function (k) { return match(k, "cat"); });
    var modelPool = K.filter(function (k) { return match(k, "models"); });
    var filtered = !!(state.cat || state.models.length || state.platform || state.stage || state.q);

    var catChips = '<button type="button" class="chip" data-cat="" aria-pressed="' + (!state.cat) + '">All <span class="n">' + catPool.length + "</span></button>" +
      categories.map(function (c) {
        var n = catPool.filter(function (k) { return k.category === c; }).length;
        return '<button type="button" class="chip' + (n ? "" : " none") + '" data-cat="' + esc(c) + '" aria-pressed="' + (state.cat === c) + '">' +
          esc(c) + ' <span class="n">' + n + "</span></button>";
      }).join("");
    var modelChips = '<button type="button" class="chip" data-model="" aria-pressed="' + (!state.models.length) + '">All models</button>' +
      models.filter(function (m) { return m.model; }).map(function (m) { /* no chip for a project without a model yet */
        var n = modelPool.filter(function (k) { return k.keys.indexOf(m.key) !== -1; }).length;
        return '<button type="button" class="chip' + (n ? "" : " none") + '" data-model="' + esc(m.key) + '" aria-pressed="' + (state.models.indexOf(m.key) !== -1) + '" title="' +
          esc(m.customer + " · " + m.projectName) + '"><i class="swatch" style="background:' + slot(m.customer) + '"></i>' + esc(m.model) +
          ' <span class="n">' + esc(m.projectName) + " · " + n + "</span></button>";
      }).join("");

    var groups = categories.map(function (c) {
      return { c: c, rows: shown.filter(function (k) { return k.category === c; }) };
    }).filter(function (g) { return g.rows.length; });

    var focus = document.activeElement && document.activeElement.id === "kq";
    main.innerHTML =
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Overview</a><span>/</span><span>Optimized kernels</span></nav>' +
      '<div class="khero"><h2>Optimized kernels</h2>' +
        "<p>The latest optimized kernel of each category for every project and model, with its measured effect. " +
        "A kernel used by several models is listed once and shows the results of all of them.</p></div>" +
      '<div class="kfilters" role="search">' +
        '<div class="kf-row"><span class="kf-label" id="kf-cat">Category</span><div class="chips" role="group" aria-labelledby="kf-cat">' + catChips + "</div></div>" +
        '<div class="kf-row"><span class="kf-label" id="kf-model">Model</span><div class="chips" role="group" aria-labelledby="kf-model">' + modelChips + "</div></div>" +
        '<div class="kf-row"><span class="kf-label">More</span><div class="kf-controls">' +
          '<select id="kplatform" aria-label="Filter by platform">' + option("", "All platforms", state.platform) +
            platforms.map(function (p) { return option(p, p, state.platform); }).join("") + "</select>" +
          '<select id="kstage" aria-label="Filter by prefill or decode">' + option("", "Prefill and decode", state.stage) +
            option("Prefill", "Used for prefill", state.stage) + option("Decode", "Used for decode", state.stage) +
            option("Both", "Used for both", state.stage) + "</select>" +
          '<label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
            '<input id="kq" type="search" placeholder="Search kernel name, flag, PR…" aria-label="Search kernels" value="' + esc(state.q) + '"></label>' +
        "</div></div>" +
      "</div>" +
      '<p class="kresult" aria-live="polite">Showing ' + shown.length + " of " + K.length + " kernels in " + groups.length +
        " categor" + (groups.length === 1 ? "y" : "ies") + (state.models.length > 1 ? " used by any of the " + state.models.length + " selected models" : "") + "." +
        (filtered ? ' <button type="button" class="link-btn" id="kclear">Clear filters</button>' : "") + "</p>" +
      (groups.length ? groups.map(function (g) {
        return '<section class="kgroup" aria-label="' + esc(g.c) + '"><h3>' + esc(g.c) + ' <span class="count">' + g.rows.length + " kernel" +
          (g.rows.length === 1 ? "" : "s") + '</span></h3><div class="klist">' + g.rows.map(cardHtml).join("") + "</div></section>";
      }).join("") : '<p class="empty">No kernels match these filters.</p>');

    if (focus) { var el = $("#kq"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    $("#kplatform").addEventListener("change", function (e) { state.platform = e.target.value; update(); });
    $("#kstage").addEventListener("change", function (e) { state.stage = e.target.value; update(); });
    $("#kq").addEventListener("input", function (e) { state.q = e.target.value.trim(); update(); });
  }
  function update() { syncUrl(); render(); }

  main.addEventListener("click", function (e) {
    if (e.target.id === "kclear") { state = { cat: "", models: [], platform: "", stage: "", q: "" }; update(); return; }
    var c = e.target.closest("[data-cat]");
    if (c) { state.cat = state.cat === c.dataset.cat ? "" : c.dataset.cat; update(); return; }
    var m = e.target.closest("[data-model]");
    if (m) {
      var key = m.dataset.model, i = state.models.indexOf(key);
      if (!key) state.models = [];
      else if (i === -1) state.models.push(key);
      else state.models.splice(i, 1);
      update();
    }
  });

  $("#footer").innerHTML = "Generated " + esc(DATA.generated) + " from <code>projects/kernels/kernels.json</code> and <code>results.json</code> (categories: <code>kernels</code> sheet of <code>" + esc(DATA.source) + "</code>). Rebuild with <code>python3 scripts/build_data.py</code>.";

  render();

  /* deep link kernel.html#k-<id> */
  function focusKernel() {
    var m = /^#(k-[a-z0-9-]+)$/.exec(location.hash);
    var el = m && document.getElementById(m[1]);
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }
  window.addEventListener("hashchange", focusKernel);
  focusKernel();
})();
