/* PRC FDE Project Overview - renders window.FDE_DATA (built from the Excel tracker). */
(function () {
  "use strict";

  var DATA = window.FDE_DATA;
  var $ = function (sel) { return document.querySelector(sel); };

  if (!DATA || !Array.isArray(DATA.deployments)) {
    document.querySelector("main").innerHTML =
      '<p class="empty">No data found. Run <code>python3 scripts/build_data.py</code> to generate <code>pages/data.js</code>.</p>';
    return;
  }

  var deps = DATA.deployments;

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? u : null; }
  function link(url, text, cls) {
    var u = safeUrl(url);
    if (!u) return esc(text);
    return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer"' + (cls ? ' class="' + cls + '"' : "") + ">" + esc(text) + "</a>";
  }
  function uniq(arr) { return arr.filter(function (v, i) { return v && arr.indexOf(v) === i; }); }
  function isNA(s) { return !s || /^n\/?a\b/i.test(s) || /^none$/i.test(s); }
  function specKind(s) {
    if (!s || /^none$/i.test(s)) return "None";
    if (/dflash/i.test(s)) return "DFlash";
    if (/dspark/i.test(s)) return "DSpark";
    if (/mtp|eagle/i.test(s)) return "MTP";
    return "Other";
  }
  var PD_LABEL = { yes: "PD disaggregated", simulated: "Simulated (fake prefill)", no: "Not used", unknown: "Not specified" };
  var ICON = {
    check: '<svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.5l4.5-5"/></svg>',
    half: '<svg viewBox="0 0 12 12"><path d="M3 6h6"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
    hf: '<svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg>'
  };

  /* Customers keep a fixed categorical slot in order of first appearance -
     colour follows the entity, so filtering never repaints them. */
  var customers = uniq(deps.map(function (d) { return d.project; }));
  function slot(customer) { return "var(--series-" + ((customers.indexOf(customer) % 8) + 1) + ")"; }
  var platforms = uniq(deps.map(function (d) { return d.platform; })).sort();
  var NO_PROJECT = "Unassigned";
  function projOf(d) { return d.projectName || NO_PROJECT; }
  /* projects ordered by customer, then first appearance */
  var projects = [];
  customers.forEach(function (cu) {
    deps.forEach(function (d) { if (d.project === cu && projects.indexOf(projOf(d)) === -1) projects.push(projOf(d)); });
  });
  function projCustomers(p) { return uniq(deps.filter(function (d) { return projOf(d) === p; }).map(function (d) { return d.project; })); }

  /* ---------- state ---------- */
  var state = { q: "", customer: "", proj: "", platform: "", spec: "", pd: "", view: "cards", sortKey: null, sortDir: 1 };

  function matches(d) {
    if (state.customer && d.project !== state.customer) return false;
    if (state.proj && projOf(d) !== state.proj) return false;
    if (state.platform && d.platform !== state.platform) return false;
    if (state.spec && specKind(d.speculative) !== state.spec) return false;
    if (state.pd && d.pd.status !== state.pd) return false;
    if (state.q) {
      var hay = [d.project, d.projectName, d.model, d.kpi ? d.kpi.comment : "", d.platform, d.parallelism, d.speculative, d.pd.text, d.readme.label]
        .concat(d.components.map(function (c) { return c.label + " " + c.note + " " + (c.url || ""); }))
        .join(" ").toLowerCase();
      var terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
    }
    return true;
  }

  /* ---------- header + stats ---------- */
  $("#updated").textContent = "Data: " + DATA.source + " · updated " + DATA.sourceModified;

  function renderStats() {
    var models = uniq(deps.map(function (d) { return d.model; }).filter(Boolean));
    var pdYes = deps.filter(function (d) { return d.pd.status === "yes" || d.pd.status === "simulated"; }).length;
    var spec = deps.filter(function (d) { var k = specKind(d.speculative); return k !== "None" && k !== "Other"; }).length;
    var tiles = [
      ["Customers", customers.length, customers.join(" · ")],
      ["Projects", projects.filter(function (p) { return p !== NO_PROJECT; }).length, projects.join(" · ")],
      ["Deployments", deps.length, "model × platform rows"],
      ["Models", models.length, DATA.models.length + " in catalog"],
      ["Platforms", platforms.length, platforms.join(" · ")],
      ["Speculative decoding", spec + " / " + deps.length, "PD disaggregation: " + pdYes + " / " + deps.length]
    ];
    $("#stats").innerHTML = tiles.map(function (t) {
      return '<div class="stat"><div class="stat-label">' + esc(t[0]) + '</div><div class="stat-value">' + esc(t[1]) +
        '</div><div class="stat-sub" title="' + esc(t[2]) + '">' + esc(t[2]) + "</div></div>";
    }).join("");
  }

  /* ---------- platform chart: one bar per platform, segmented by customer ---------- */
  var tip = $("#tooltip");
  function showTip(html, ev) {
    tip.innerHTML = html; tip.hidden = false;
    var x = ev.clientX + 14, y = ev.clientY + 14, r = tip.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  function hideTip() { tip.hidden = true; }

  function renderPlatformChart() {
    var counts = platforms.map(function (p) {
      var rows = deps.filter(function (d) { return d.platform === p; });
      return { platform: p, rows: rows };
    }).sort(function (a, b) { return b.rows.length - a.rows.length || a.platform.localeCompare(b.platform); });
    var max = Math.max.apply(null, counts.map(function (c) { return c.rows.length; })) || 1;
    var html = counts.map(function (c, i) {
      var segs = customers.map(function (cu) {
        var n = c.rows.filter(function (d) { return d.project === cu; }).length;
        return n ? '<span class="hbar-seg" style="flex:' + n + ';background:' + slot(cu) + '"></span>' : "";
      }).join("");
      return '<div class="hbar-row" data-i="' + i + '"><span class="hbar-label">' + esc(c.platform) + '</span>' +
        '<div class="hbar-track"><div class="hbar-fill" style="width:' + (c.rows.length / max * 100) + '%">' + segs + "</div></div>" +
        '<span class="hbar-value">' + c.rows.length + "</span></div>";
    }).join("");
    var legend = '<div class="legend" aria-hidden="true">' + customers.map(function (cu) {
      return '<span><i class="swatch" style="background:' + slot(cu) + '"></i>' + esc(cu) + "</span>";
    }).join("") + "</div>";
    var el = $("#platform-chart");
    el.innerHTML = html + legend;
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", counts.map(function (c) { return c.platform + ": " + c.rows.length + " deployments"; }).join("; "));
    Array.prototype.forEach.call(el.querySelectorAll(".hbar-row"), function (row) {
      var c = counts[+row.dataset.i];
      var body = "<strong>" + esc(c.platform) + " · " + c.rows.length + " deployment" + (c.rows.length === 1 ? "" : "s") + "</strong>" +
        c.rows.map(function (d) {
          return '<div class="tt-row"><i class="swatch" style="background:' + slot(d.project) + '"></i>' + esc(projOf(d)) + (d.model ? " · " + esc(d.model) : "") + "</div>";
        }).join("");
      row.addEventListener("mousemove", function (ev) { showTip(body, ev); });
      row.addEventListener("mouseleave", hideTip);
      row.addEventListener("click", function () { setFilter("platform", state.platform === c.platform ? "" : c.platform); });
      row.style.cursor = "pointer";
    });
  }

  /* ---------- customer list ---------- */
  function renderCustomers() {
    $("#customer-list").innerHTML = customers.map(function (cu) {
      var rows = deps.filter(function (d) { return d.project === cu; });
      var plats = uniq(rows.map(function (d) { return d.platform; })).join(", ");
      var projs = uniq(rows.map(projOf));
      return '<div class="customer-block">' +
        '<button type="button" class="customer" data-customer="' + esc(cu) + '" aria-pressed="' + (state.customer === cu) + '">' +
        '<span class="avatar" style="background:' + slot(cu) + '" aria-hidden="true">' + esc(cu.charAt(0)) + "</span>" +
        '<span><span class="customer-name">' + esc(cu) + '</span><br><span class="customer-meta">' + esc(plats) + "</span></span>" +
        '<span class="customer-count" aria-label="' + rows.length + ' deployments">' + rows.length + "</span></button>" +
        '<div class="proj-list">' + projs.map(function (p) {
          var n = rows.filter(function (d) { return projOf(d) === p; }).length;
          return '<button type="button" class="proj-pill" data-proj="' + esc(p) + '" aria-pressed="' + (state.proj === p) + '">' +
            esc(p) + ' <span class="proj-n">' + n + "</span></button>";
        }).join("") + "</div></div>";
    }).join("");
  }

  /* ---------- filters ---------- */
  function option(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function renderFilters() {
    $("#customer-chips").innerHTML = [""].concat(customers).map(function (cu) {
      return '<button type="button" class="chip" data-customer="' + esc(cu) + '" aria-pressed="' + (state.customer === cu) + '">' +
        (cu ? '<i class="swatch" style="background:' + slot(cu) + '"></i>' + esc(cu) : "All customers") + "</button>";
    }).join("");
    $("#project-filter").innerHTML = option("", "All projects", state.proj) +
      projects.map(function (p) { return option(p, p, state.proj); }).join("");
    $("#platform-filter").innerHTML = option("", "All platforms", state.platform) +
      platforms.map(function (p) { return option(p, p, state.platform); }).join("");
    var specs = uniq(deps.map(function (d) { return specKind(d.speculative); }));
    $("#spec-filter").innerHTML = option("", "Any speculative", state.spec) +
      ["MTP", "DFlash", "DSpark", "Other", "None"].filter(function (k) { return specs.indexOf(k) !== -1; })
        .map(function (k) { return option(k, k === "None" ? "No speculative" : k, state.spec); }).join("");
    $("#pd-filter").innerHTML = option("", "Any PD setup", state.pd) +
      ["yes", "simulated", "no", "unknown"].filter(function (k) { return deps.some(function (d) { return d.pd.status === k; }); })
        .map(function (k) { return option(k, "PD: " + PD_LABEL[k], state.pd); }).join("");
  }

  function setFilter(key, value) {
    state[key] = value;
    renderFilters(); renderCustomers(); renderResults(); renderModels(); renderKernels();
  }

  /* ---------- cards ---------- */
  function pdHtml(pd) {
    var icon = pd.status === "yes" ? ICON.check : pd.status === "simulated" ? ICON.half : "";
    var note = pd.text.replace(/^(yes|no)\b\s*(\(fake prefill\))?\s*[-–:]?\s*/i, "");
    return '<span class="status ' + pd.status + '"><span class="status-dot" aria-hidden="true">' + icon + "</span>" +
      esc(PD_LABEL[pd.status]) + "</span>" +
      (note ? '<span class="status-note">' + esc(note) + "</span>" : "") +
      (pd.url ? '<span class="status-note">' + link(pd.url, "PD guide ↗") + "</span>" : "");
  }

  function compHtml(c) {
    var val;
    if (c.url) val = link(c.url, c.label) + (c.note ? ' <span class="note">' + esc(c.note) + "</span>" : "");
    else if (isNA(c.label)) val = '<span class="na">' + esc(c.label || "—") + "</span>";
    else val = esc(c.label);
    return '<div class="stack-row"><span class="stack-name">' + esc(c.name) + '</span><span class="stack-val">' + val + "</span></div>";
  }

  /* KPI% indicator: value + meter (attainment = current / goal) */
  function kpiPct(d) { return d.kpi && d.kpi.pct != null ? d.kpi.pct : null; }
  function fmtPct(p) { return (Math.round(p * 1000) / 10) + "%"; }
  function kpiStatus(p) { return p == null ? "none" : p >= 1 ? "met" : "below"; }
  function meterHtml(p) {
    var w = p == null ? 0 : Math.max(2, Math.min(p, 1) * 100);
    return '<span class="meter" aria-hidden="true"><span class="meter-fill ' + kpiStatus(p) + '" style="width:' + w + '%"></span>' +
      '<span class="meter-goal" title="Goal (100%)"></span></span>';
  }
  function kpiBlock(d) {
    var p = kpiPct(d), st = kpiStatus(p), k = d.kpi || {};
    if (st === "none") {
      return '<div class="kpi none"><div class="kpi-top"><span class="fact-label">KPI%</span>' +
        '<span class="kpi-state">No KPI data yet</span></div></div>';
    }
    var label = st === "met" ? "Goal met" : st === "below" ? "Below goal" : "No KPI data yet";
    var detail = (k.current || k.goal) ? "Current " + esc(k.current || "—") + " / goal " + esc(k.goal || "—") : "";
    return '<div class="kpi ' + st + '" role="group" aria-label="KPI attainment">' +
      '<div class="kpi-top"><span class="fact-label">KPI%</span>' +
        '<span class="kpi-value">' + (p == null ? "—" : fmtPct(p)) + "</span></div>" +
      meterHtml(p) +
      '<div class="kpi-meta"><span class="kpi-state">' + (st === "met" ? ICON.check.replace("<svg", '<svg class="kpi-icon"') : "") + esc(label) + "</span>" +
        (detail ? '<span class="muted">' + detail + "</span>" : "") + "</div>" +
      (k.comment ? '<div class="kpi-comment" title="' + esc(k.comment) + '">' + esc(k.comment) + "</div>" : "") +
    "</div>";
  }

  function cardHtml(d) {
    var complete = d.parallelism || d.speculative || d.components.some(function (c) { return c.label; });
    var body = kpiBlock(d) + (complete
      ? '<div class="facts">' +
          '<div class="fact"><div class="fact-label">Parallelism</div><div class="fact-value">' + (d.parallelism ? esc(d.parallelism) : '<span class="muted">—</span>') + "</div></div>" +
          '<div class="fact"><div class="fact-label">Speculative</div><div class="fact-value">' + (d.speculative ? esc(d.speculative) : '<span class="muted">—</span>') + "</div></div>" +
          '<div class="fact wide"><div class="fact-label">PD disaggregation</div><div class="fact-value">' + pdHtml(d.pd) + "</div></div>" +
        "</div>" +
        '<div class="stack"><div class="stack-title">Software stack</div>' + d.components.map(compHtml).join("") + "</div>"
      : '<div class="pending">Details pending: no deployment guide or stack recorded in the tracker yet.</div>');
    return '<article class="card"' + (d.page ? ' id="card-' + esc(d.page) + '"' : "") + ' style="--c:' + slot(d.project) + '">' +
      '<div class="card-head"><div><h4 class="card-title">' + (d.modelUrl ? link(d.modelUrl, d.model) : esc(d.model || projOf(d))) + "</h4>" +
      '<div class="card-customer"><i class="swatch" style="background:' + slot(d.project) + '"></i>' + esc(d.project) +
      ' <span class="proj-tag">' + esc(projOf(d)) + "</span></div></div>" +
      (d.platform ? '<span class="platform">' + esc(d.platform) + "</span>" : "") + "</div>" +
      '<div class="card-body">' + body + "</div>" +
      '<div class="card-foot">' +
        (d.readme.url
          ? '<a class="btn primary" href="' + esc(safeUrl(d.readme.url)) + '" target="_blank" rel="noopener noreferrer">' + ICON.doc + "Deployment guide</a>"
          : '<span class="btn disabled">' + ICON.doc + "No guide yet</span>") +
        (d.modelUrl ? '<a class="btn" href="' + esc(safeUrl(d.modelUrl)) + '" target="_blank" rel="noopener noreferrer">' + ICON.hf + "Model card</a>" : "") +
        (d.page ? '<a class="btn page-btn" href="project.html?p=' + encodeURIComponent(d.page) + '">Project page →</a>' : "") +
      "</div></article>";
  }

  function renderCards(rows) {
    /* one group per (customer, project), in customer order */
    var groups = [];
    customers.forEach(function (cu) {
      projects.forEach(function (p) {
        var r = rows.filter(function (d) { return d.project === cu && projOf(d) === p; });
        if (r.length) groups.push({ cu: cu, p: p, rows: r });
      });
    });
    $("#cards").innerHTML = groups.map(function (g) {
      var plats = uniq(g.rows.map(function (d) { return d.platform; })).join(" · ");
      return '<section><div class="group-head"><i class="swatch" style="background:' + slot(g.cu) + '"></i><h3>' + esc(g.p) +
        '</h3><span class="group-cust">' + esc(g.cu) + '</span><span class="count">' + g.rows.length + " deployment" +
        (g.rows.length === 1 ? "" : "s") + (plats ? " · " + esc(plats) : "") + "</span></div>" +
        '<div class="group-grid">' + g.rows.map(cardHtml).join("") + "</div></section>";
    }).join("");
  }

  /* ---------- table ---------- */
  var COLS = [
    { key: "project", label: "Customer", get: function (d) { return d.project; } },
    { key: "projectName", label: "Project", get: function (d) { return d.projectName; }, html: function (d) { return d.projectName ? esc(d.projectName) : '<span class="na">' + NO_PROJECT + "</span>"; } },
    { key: "model", label: "Model", get: function (d) { return d.model; }, html: function (d) { return d.modelUrl ? link(d.modelUrl, d.model) : d.model ? esc(d.model) : '<span class="na">—</span>'; } },
    { key: "platform", label: "Platform", get: function (d) { return d.platform; } },
    { key: "parallelism", label: "Parallelism", get: function (d) { return d.parallelism; } },
    { key: "speculative", label: "Speculative", get: function (d) { return d.speculative; } },
    { key: "kpi", label: "KPI%", num: true, get: kpiPct, html: function (d) {
        var p = kpiPct(d), k = d.kpi || {};
        if (p == null) return '<span class="na">—</span>';
        return '<div class="kpi-cell ' + kpiStatus(p) + '" title="' + esc((k.current || "") + " / " + (k.goal || "") + (k.comment ? " · " + k.comment : "")) + '">' +
          '<span class="kpi-value">' + fmtPct(p) + "</span>" + meterHtml(p) + "</div>";
      } },
    { key: "pd", label: "PD disaggregation", get: function (d) { return PD_LABEL[d.pd.status]; }, html: function (d) { return pdHtml(d.pd); } }
  ].concat(["SGLang", "AITER", "FlyDSL", "MoRI", "PyHIP"].map(function (name, i) {
    return {
      key: "c" + i, label: name, mono: true,
      get: function (d) { return d.components[i].label; },
      html: function (d) {
        var c = d.components[i];
        if (c.url) return link(c.url, c.label) + (c.note ? ' <span class="muted">' + esc(c.note) + "</span>" : "");
        return isNA(c.label) ? '<span class="na">' + esc(c.label || "—") + "</span>" : esc(c.label);
      }
    };
  })).concat([{ key: "readme", label: "Guide", get: function (d) { return d.readme.label; }, html: function (d) { return d.readme.url ? link(d.readme.url, "Open ↗") : '<span class="na">—</span>'; } }]);

  function renderTable(rows) {
    if (state.sortKey) {
      var col = COLS.filter(function (c) { return c.key === state.sortKey; })[0];
      rows = rows.slice().sort(function (a, b) {
        var x = col.get(a), y = col.get(b);
        if (col.num) {
          if (x == null && y == null) return 0;
          if (x == null) return 1;
          if (y == null) return -1;
          return state.sortDir * (x - y);
        }
        return state.sortDir * String(x || "").localeCompare(String(y || ""), undefined, { numeric: true });
      });
    }
    var head = "<tr>" + COLS.map(function (c) {
      var sort = state.sortKey === c.key ? (state.sortDir > 0 ? "ascending" : "descending") : "none";
      return '<th scope="col" tabindex="0" data-key="' + c.key + '" aria-sort="' + sort + '">' + esc(c.label) + "</th>";
    }).join("") + "</tr>";
    var body = rows.map(function (d) {
      return "<tr>" + COLS.map(function (c, i) {
        var inner = c.html ? c.html(d) : esc(c.get(d));
        if (i === 0) inner = '<span class="status"><i class="swatch" style="background:' + slot(d.project) + '"></i>' + inner + "</span>";
        return "<td" + (c.mono ? ' class="mono"' : "") + ">" + inner + "</td>";
      }).join("") + "</tr>";
    }).join("");
    $("#table-wrap").innerHTML = '<table><caption class="sr-only" hidden>Deployments</caption><thead>' + head + "</thead><tbody>" + body + "</tbody></table>";
  }

  function renderResults() {
    var rows = deps.filter(matches);
    $("#result-count").textContent = rows.length === deps.length ? "(" + rows.length + ")" : "(" + rows.length + " of " + deps.length + ")";
    $("#empty").hidden = rows.length > 0;
    $("#cards").hidden = state.view !== "cards" || !rows.length;
    $("#table-wrap").hidden = state.view !== "table" || !rows.length;
    if (state.view === "cards") renderCards(rows); else renderTable(rows);
  }

  /* ---------- models ---------- */
  /* Model catalog follows the customer / project selection; no selection shows the whole catalog. */
  function baseName(n) { return n.replace(/\s*\(.*?\)\s*/g, "").trim(); }
  function usesModel(d, name) { return d.model === name || baseName(d.model) === name; }
  function renderModels() {
    var scoped = !!(state.customer || state.proj);
    var scope = deps.filter(function (d) {
      return (!state.customer || d.project === state.customer) && (!state.proj || projOf(d) === state.proj);
    });
    var list = DATA.models.map(function (m) { return { name: m.name, url: m.url }; });
    /* deployment models missing from the models sheet still show (without a link) */
    scope.forEach(function (d) {
      if (!d.model) return; /* project without a model yet */
      if (!list.some(function (m) { return usesModel(d, m.name); }) && !list.some(function (m) { return m.name === baseName(d.model); })) {
        list.push({ name: baseName(d.model), url: d.modelUrl });
      }
    });
    var rows = list.map(function (m) {
      return { m: m, used: scope.filter(function (d) { return usesModel(d, m.name); }) };
    }).filter(function (r) { return !scoped || r.used.length; });

    var label = [state.customer, state.proj].filter(Boolean).join(" · ");
    $("#models-scope").innerHTML = scoped
      ? 'Showing ' + rows.length + " model" + (rows.length === 1 ? "" : "s") + " used by <strong>" + esc(label) + '</strong> <button type="button" class="link-btn" id="models-all">Show all models</button>'
      : "All " + rows.length + " models in the catalog";

    $("#models").innerHTML = rows.map(function (r) {
      var m = r.m, repo = m.url ? m.url.replace(/^https?:\/\/huggingface\.co\//, "") : "";
      var where = uniq(r.used.map(projOf)).join(", ");
      return '<div class="model"><div><div class="model-name">' + (m.url ? link(m.url, m.name) : esc(m.name)) + "</div>" +
        (repo ? '<div class="model-repo">' + esc(repo) + "</div>" : "") +
        (scoped && where ? '<div class="model-repo">' + esc(where) + "</div>" : "") + "</div>" +
        '<span class="model-used">' + (r.used.length ? r.used.length + " deployment" + (r.used.length === 1 ? "" : "s") : "not deployed") + "</span></div>";
    }).join("") || '<p class="empty">No models for this selection.</p>';
  }

  /* ---------- optimized kernels ---------- */
  /* Kernel categories of the deployments that pass the current filters; each tile opens
     kernel.html on that category, limited to the same models. */
  var kernels = Array.isArray(DATA.kernels) ? DATA.kernels : [];
  function depKey(d) { return d.page || "d" + deps.indexOf(d); }
  function usedBy(k, d) { return k.uses.some(function (u) { return u.projectName === d.projectName && u.model === d.model; }); }
  var K_FOLD = 3;       /* categories shown before "Show all" */
  var kOpen = false;
  function renderKernels() {
    var sec = $("#kernels");
    if (!kernels.length) { sec.hidden = true; return; }
    var scope = deps.filter(matches);
    var scoped = scope.length !== deps.length;
    var mine = kernels.filter(function (k) { return scope.some(function (d) { return usedBy(k, d); }); });
    var cats = uniq(kernels.map(function (k) { return k.category; }));
    var mlist = scope.map(depKey).map(encodeURIComponent).join(",");
    var tiles = cats.map(function (c) {
      var rows = mine.filter(function (k) { return k.category === c; });
      if (!rows.length) return "";
      var users = scope.filter(function (d) { return rows.some(function (k) { return usedBy(k, d); }); });
      var shared = rows.filter(function (k) { return k.uses.length > 1; }).length;
      var stages = ["Prefill", "Decode"].filter(function (s) { return rows.some(function (k) { return k.stage === s || k.stage === "Both"; }); });
      return '<a class="kcat" href="kernel.html?c=' + encodeURIComponent(c) + (scoped ? "&m=" + mlist : "") + '" title="' +
        esc(users.map(function (d) { return baseName(d.model) + " (" + projOf(d) + ")"; }).join("\n")) + '">' +
        '<span class="kcat-row"><span class="kcat-name">' + esc(c) + '</span><span class="kcat-n">' + rows.length + " kernel" + (rows.length === 1 ? "" : "s") + "</span></span>" +
        '<span class="kcat-row"><span class="kcat-stages">' + stages.map(function (s) { return '<span class="kbadge">' + s + "</span>"; }).join("") +
          (shared ? '<span class="kbadge shared">' + shared + " shared</span>" : "") + "</span>" +
          '<span class="kcat-n">' + users.length + " model" + (users.length === 1 ? "" : "s") + "</span></span></a>";
    }).filter(Boolean);
    var hidden = Math.max(0, tiles.length - K_FOLD);
    $("#kernels-scope").innerHTML = (scoped
      ? mine.length + " kernel" + (mine.length === 1 ? "" : "s") + " in " + tiles.length + " categor" + (tiles.length === 1 ? "y" : "ies") +
        " used by the " + scope.length + " selected deployment" + (scope.length === 1 ? "" : "s")
      : mine.length + " kernels in " + tiles.length + " categories across all deployments") +
      ' · <a href="kernel.html' + (scoped ? "?m=" + mlist : "") + '">Open kernel page →</a>';
    $("#kcats").innerHTML = tiles.length ? (kOpen ? tiles : tiles.slice(0, K_FOLD)).join("") +
        (hidden ? '<button type="button" class="kcat kcat-more" id="kcats-toggle" aria-expanded="' + kOpen + '" aria-controls="kcats">' +
          (kOpen ? "Show fewer categories ▴" : "Show all " + tiles.length + " categories ▾") + "</button>" : "")
      : '<p class="empty">No optimized kernels recorded for this selection.</p>';
  }

  /* ---------- events ---------- */
  document.addEventListener("click", function (e) {
    if (e.target.id === "kcats-toggle") { kOpen = !kOpen; renderKernels(); var kt = $("#kcats-toggle"); if (kt) kt.focus(); return; }
    if (e.target.id === "models-all") { state.customer = ""; setFilter("proj", ""); return; }
    var pj = e.target.closest("[data-proj]");
    if (pj) { var pv = pj.dataset.proj; setFilter("proj", state.proj === pv ? "" : pv); return; }
    var t = e.target.closest("[data-customer]");
    if (t) { var cu = t.dataset.customer; setFilter("customer", state.customer === cu ? "" : cu); return; }
    var v = e.target.closest("[data-view]");
    if (v) {
      state.view = v.dataset.view;
      Array.prototype.forEach.call(document.querySelectorAll("[data-view]"), function (b) { b.setAttribute("aria-pressed", String(b === v)); });
      renderResults(); return;
    }
    var th = e.target.closest("th[data-key]");
    if (th) sortBy(th.dataset.key);
  });
  document.addEventListener("keydown", function (e) {
    var th = e.target.closest && e.target.closest("th[data-key]");
    if (th && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); sortBy(th.dataset.key); }
  });
  function sortBy(key) {
    if (state.sortKey === key) state.sortDir = -state.sortDir; else { state.sortKey = key; state.sortDir = 1; }
    renderResults();
  }
  $("#q").addEventListener("input", function (e) { state.q = e.target.value.trim(); renderResults(); renderKernels(); });
  $("#project-filter").addEventListener("change", function (e) { setFilter("proj", e.target.value); });
  $("#platform-filter").addEventListener("change", function (e) { setFilter("platform", e.target.value); });
  $("#spec-filter").addEventListener("change", function (e) { setFilter("spec", e.target.value); });
  $("#pd-filter").addEventListener("change", function (e) { setFilter("pd", e.target.value); });

  $("#theme-toggle").addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("fde-theme", root.dataset.theme); } catch (e) {}
  });

  $("#footer").innerHTML = "Generated " + esc(DATA.generated) + " from <code>" + esc(DATA.source) +
    "</code> (last modified " + esc(DATA.sourceModified) + "). Rebuild with <code>python3 scripts/build_data.py</code>.";

  renderStats();
  renderPlatformChart();
  renderCustomers();
  renderFilters();
  renderResults();
  renderModels();
  renderKernels();

  /* deep link from a project page: index.html#card-<slug> */
  function focusCard() {
    var m = /^#card-([a-z0-9-]+)$/.exec(location.hash);
    if (!m) return;
    var el = document.getElementById("card-" + m[1]);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }
  window.addEventListener("hashchange", focusCard);
  focusCard();
})();
