/* Project page: renders projects/<slug>.js (built by scripts/build_project_pages.py). */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? u : null; }
  function link(url, text, cls) {
    var u = safeUrl(url);
    return u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer"' + (cls ? ' class="' + cls + '"' : "") + ">" + text + "</a>" : text;
  }
  /* `code` spans in curated text */
  function rich(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>"); }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(iso, withYear) {
    var p = iso.split("-");
    return MONTHS[+p[1] - 1] + " " + (+p[2]) + (withYear ? ", " + p[0] : "");
  }

  /* theme toggle (same behaviour as the overview) */
  $("#theme-toggle").addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("fde-theme", root.dataset.theme); } catch (e) {}
  });

  var slug = new URLSearchParams(location.search).get("p") || "";
  if (!/^[a-z0-9-]+$/.test(slug)) return fail("No project selected.");
  // Published (encrypted) build: assets/gate.js unlocks the data and maps the slug
  // to an opaque file name; the local build loads projects/<slug>.js directly.
  var sealed = !!(window.FDE_GATE && window.FDE_SEALED);
  var path = sealed ? window.FDE_GATE.dataFile(slug) : Promise.resolve("projects/" + slug + ".js");
  path.then(function (src) {
    var s = document.createElement("script");
    s.src = src + "?t=" + Date.now();
    s.onload = function () {
      var data = sealed ? window.FDE_GATE.unseal(window.FDE_SEALED) : Promise.resolve(window.FDE_PROJECT);
      data.then(function (d) { d ? render(d) : fail("Project data is empty."); },
                function (e) { fail(e.message); });
    };
    s.onerror = function () { fail("No page found for project “" + slug + "”. Run scripts/build_project_pages.py."); };
    document.head.appendChild(s);
  }, function (e) { fail(e.message); });

  function fail(msg) {
    $("#main").innerHTML = '<p class="empty">' + esc(msg) + ' <a href="index.html">Back to overview</a></p>';
  }

  function render(P) {
    document.title = P.project + (P.model ? " · " + P.model : "") + " · PRC FDE";
    $("#updated").textContent = "Data updated " + P.generated;
    var repoByKey = {};
    P.trackedRepos.forEach(function (r) { repoByKey[r.name.toLowerCase()] = r; });

    function srcChip(src) {
      var key = String(src[0]).toLowerCase(), num = src[1];
      var r = repoByKey[key], pr = P.prIndex[key + "#" + num];
      var name = r ? r.name : src[0];
      var url = pr ? pr.url : r ? "https://github.com/" + r.repo + "/pull/" + num : null;
      var open = pr && pr.status === "open";
      return link(url, esc(name) + " #" + num + (open ? " · open" : ""), "src-chip" + (open ? " open" : ""));
    }

    var html = "";

    /* ---- hero ---- */
    html += '<nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Overview</a><span>/</span>' +
      '<a href="index.html#card-' + esc(P.slug) + '">' + esc(P.customer) + " · " + esc(P.project) + "</a></nav>";
    html += '<section class="hero">' +
      '<div class="hero-main">' +
        '<div class="hero-tags"><span class="proj-tag">' + esc(P.customer) + '</span>' +
          (P.platform ? '<span class="platform">' + esc(P.platform) + "</span>" : "") + "</div>" +
        "<h2>" + esc(P.project) + "</h2>" +
        '<p class="hero-model">' + esc(P.title) + "</p>" +
        (P.intro ? '<p class="hero-intro">' + rich(P.intro) + "</p>" : "") +
      "</div>" +
      '<div class="hero-actions">' +
        (P.readme ? '<a class="btn primary" href="' + esc(safeUrl(P.readme)) + '" target="_blank" rel="noopener noreferrer">Deployment guide</a>' : "") +
        '<a class="btn" href="index.html#card-' + esc(P.slug) + '">← Overview card</a>' +
      "</div></section>";

    /* ---- config facts ---- */
    html += '<section class="facts-row" aria-label="Deployment configuration">' +
      [["Parallelism", P.parallelism], ["Speculative", P.speculative], ["PD disaggregation", P.pd]].map(function (f) {
        return '<div class="fact"><div class="fact-label">' + f[0] + '</div><div class="fact-value">' + (f[1] ? esc(f[1]) : '<span class="muted">—</span>') + "</div></div>";
      }).join("") + "</section>";

    /* ---- summary ---- */
    html += '<section id="summary" aria-labelledby="sum-title"><div class="section-head"><h2 id="sum-title">Summary</h2></div>';
    if (P.highlights.length) {
      html += '<div class="highlights">' + P.highlights.map(function (h) {
        return '<div class="stat highlight"><div class="stat-value">' + esc(h.value) + '</div><div class="hl-label">' + esc(h.label) +
          '</div><div class="hl-detail">' + rich(h.detail) + "</div>" + (h.source ? '<div class="hl-src">' + srcChip(h.source) + "</div>" : "") + "</div>";
      }).join("") + "</div>";
    }
    html += '<div class="areas">' + P.areas.map(function (a) {
      return '<article class="panel area"><h3>' + esc(a.title) + "</h3><ul>" + a.items.map(function (it) {
        return '<li class="' + (it.status === "open" ? "pending-item" : "") + '"><span>' + rich(it.text) + "</span>" +
          (it.source ? '<span class="src-list">' + it.source.map(srcChip).join("") + "</span>" : "") + "</li>";
      }).join("") + "</ul></article>";
    }).join("") + "</div>";
    if (P.notes) html += '<p class="note">' + rich(P.notes) + "</p>";
    html += "</section>";

    /* ---- referenced repos ---- */
    html += '<section aria-labelledby="repo-title"><div class="section-head"><h2 id="repo-title">Referenced repositories</h2></div>' +
      '<div class="table-wrap"><table class="repo-table"><thead><tr><th>Component</th><th>Repository / ref</th><th>Details</th></tr></thead><tbody>' +
      P.stack.map(function (c) {
        var tr = repoByKey[c.name.toLowerCase()];
        var details = tr
          ? "Branch created " + fmtDate(tr.created, true) +
            (tr.forkBase ? " (forked from <code>" + esc(tr.forkBase) + "</code> at " + fmtDate(tr.forkPoint, true) + ")" : " (standalone branch)") + " · " +
            tr.commits + " commits · " + tr.merged + "/" + tr.prs + " PRs merged" +
            (tr.shared ? ' <span class="muted">(shared branch: ' + tr.prs + " of " + tr.shared.prsTotal + " PRs are for this model" +
              (tr.shared.unassigned ? "; " + tr.shared.unassigned + " new PR/commit(s) not classified yet, hidden" : "") + ")</span>" : "") +
            " · head " +
            link("https://github.com/" + tr.repo + "/commit/" + tr.head.sha, "<code>" + esc(tr.head.sha.slice(0, 7)) + "</code>") + " (" + fmtDate(tr.head.date, true) + ")"
          : (c.note ? esc(c.note) : '<span class="muted">Pinned dependency</span>');
        var ref = c.url ? link(c.url, "<code>" + esc(c.label) + "</code>") : '<span class="na">' + esc(c.label) + "</span>";
        return "<tr><td><strong>" + esc(c.name) + "</strong></td><td>" + ref + "</td><td>" + details + "</td></tr>";
      }).join("") +
      P.extraRefs.map(function (r) {
        return '<tr><td><strong>Docs</strong></td><td colspan="2">' + link(r.url, esc(r.label)) + "</td></tr>";
      }).join("") +
      "</tbody></table></div></section>";

    /* ---- weekly updates ---- */
    var repoNames = P.trackedRepos.map(function (r) { return r.name; });
    html += '<section aria-labelledby="wk-title"><div class="section-head"><h2 id="wk-title">Weekly updates</h2>' +
      '<span class="muted">' + esc(P.trackedRepos.map(function (r) { return r.repo + "@" + r.branch; }).join(" · ")) + "</span></div>" +
      (P.trackedRepos.some(function (r) { return r.shared; })
        ? '<p class="muted">Branches shared with other models: only PRs for ' + esc(P.model) + " are listed.</p>" : "") +
      '<div class="filters wk-filters">' +
        '<div class="chips" role="group" aria-label="Repository">' + ["All"].concat(repoNames).map(function (n, i) {
          return '<button type="button" class="chip" data-repo="' + esc(n) + '" aria-pressed="' + (i === 0) + '">' + esc(n === "All" ? "All repos" : n) + "</button>";
        }).join("") + "</div>" +
        '<label class="check"><input type="checkbox" id="show-commits" checked> Direct commits</label>' +
        '<label class="check"><input type="checkbox" id="show-unmerged" checked> Open / unmerged PRs</label>' +
        '<label class="check"><input type="checkbox" id="show-empty"> Empty weeks</label>' +
        '<span class="spacer"></span><button type="button" class="btn" id="toggle-all">Expand all</button>' +
      "</div>" +
      perfCompareHtml() +
      '<div id="weeks" class="weeks"></div></section>';

    $("#main").innerHTML = html;
    $("#footer").innerHTML = "Generated " + esc(P.generated) + " by <code>scripts/build_project_pages.py</code> from <code>projects/" + esc(P.slug) +
      ".json</code>, the Excel tracker and the GitHub history of the tracked branches.";

    /* ---- weekly performance (pages/perf.html) ---- */
    function perfUrl(q) { return "perf.html?p=" + encodeURIComponent(P.slug) + "&" + q; }
    function perfButton(start) {
      if (!P.perf) return "";
      var pw = P.perf.weeks[start], has = pw && (pw.results.length || (pw.bench || []).length);
      return '<a class="perf-btn' + (has ? "" : " no-data") + '" href="' + perfUrl("w=" + start) + '"' +
        (has ? "" : ' title="No benchmark metrics in this week\'s PRs"') + ">" + (has ? "Performance →" : "No perf data") + "</a>";
    }
    /* default compare pair: the latest week (or `at`) and the nearest other week that
       measured a common test setup, so the comparison has rows to compare */
    function comparePair(ws, weeks, at) {
      var keys = function (k) { return weeks[k].results.map(function (r) { return r.key; }); };
      var shares = function (x, y) { var ky = keys(y); return keys(x).some(function (k) { return ky.indexOf(k) >= 0; }); };
      var i = at && ws.indexOf(at) >= 0 ? ws.indexOf(at) : ws.length - 1, j;
      for (j = i - 1; j >= 0; j--) if (shares(ws[j], ws[i])) return [ws[j], ws[i]];
      for (j = i + 1; j < ws.length; j++) if (shares(ws[i], ws[j])) return [ws[i], ws[j]];
      return i > 0 ? [ws[i - 1], ws[i]] : [ws[0], ws[1]];
    }
    function perfCompareHtml() {
      if (!P.perf) return "";
      var ws = Object.keys(P.perf.weeks).filter(function (k) { return P.perf.weeks[k].results.length; }).sort();
      if (ws.length < 2) return "";
      var pair = comparePair(ws, P.perf.weeks);
      var opts = function (sel) {
        return ws.map(function (k) { return '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">Week of " + fmtDate(k, true) + "</option>"; }).join("");
      };
      return '<div class="perf-compare" role="group" aria-label="Compare weekly performance">' +
        '<span class="perf-compare-label">Compare performance</span>' +
        '<label><span class="sr-only">Before week</span><select id="cmp-a">' + opts(pair[0]) + "</select></label>" +
        '<span aria-hidden="true">→</span>' +
        '<label><span class="sr-only">After week</span><select id="cmp-b">' + opts(pair[1]) + "</select></label>" +
        '<a class="btn primary" id="cmp-go" href="#">Compare</a></div>';
    }

    var wk = { repo: "All", commits: true, unmerged: true, empty: false };
    var STATUS = { merged: "Merged", open: "Open", closed: "Closed", commit: "Commit" };
    function renderWeeks() {
      var shownNonEmpty = 0;
      $("#weeks").innerHTML = P.weeks.map(function (w) {
        var items = w.items.filter(function (it) {
          if (wk.repo !== "All" && it.repo !== wk.repo) return false;
          if (it.kind === "commit") return wk.commits;
          if (it.status !== "merged") return wk.unmerged;
          return true;
        });
        if (!items.length && !wk.empty) return "";
        var merged = items.filter(function (it) { return it.status === "merged"; }).length;
        var open = items.length && shownNonEmpty < 4;
        if (items.length) shownNonEmpty++;
        var counts = items.length
          ? '<span class="wk-count">' + (merged ? merged + " merged" : "") + (merged && items.length > merged ? " · " : "") +
            (items.length > merged ? (items.length - merged) + " other" : "") + "</span>"
          : '<span class="wk-count muted">No updates</span>';
        return '<details class="week"' + (open ? " open" : "") + "><summary>" +
          '<span class="wk-range">' + fmtDate(w.start) + " – " + fmtDate(w.end, true) + "</span>" + counts + perfButton(w.start) + "</summary>" +
          (items.length ? '<ul class="wk-items">' + items.map(function (it) {
            var st = it.kind === "commit" ? "commit" : it.status;
            var id = it.kind === "pr" ? "#" + it.number : "<code>" + esc(it.sha) + "</code>";
            return '<li><span class="badge ' + st + '">' + STATUS[st] + '</span><span class="repo-chip">' + esc(it.repo) + "</span>" +
              '<span class="wk-title">' + link(it.url, esc(it.title)) + ' <span class="muted">' + id + "</span></span>" +
              '<span class="wk-meta">' + esc(it.author) + " · " + fmtDate(it.date) +
              (it.kind === "pr" && it.status !== "merged" && it.opened !== it.date ? " (opened " + fmtDate(it.opened) + ")" : "") + "</span></li>";
          }).join("") + "</ul>" : "") + "</details>";
      }).join("") || '<p class="empty">No updates match these filters.</p>';
    }
    renderWeeks();

    if ($("#cmp-go")) {
      var syncCompare = function () {
        var a = $("#cmp-a").value, b = $("#cmp-b").value;
        if (a > b) { var t = a; a = b; b = t; }          // always earlier -> later
        $("#cmp-go").href = perfUrl("a=" + a + "&b=" + b);
        $("#cmp-go").classList.toggle("disabled", a === b);
      };
      $("#cmp-a").addEventListener("change", syncCompare);
      $("#cmp-b").addEventListener("change", syncCompare);
      syncCompare();
    }

    document.addEventListener("click", function (e) {
      var c = e.target.closest("[data-repo]");
      if (c) {
        wk.repo = c.dataset.repo;
        Array.prototype.forEach.call(document.querySelectorAll("[data-repo]"), function (b) { b.setAttribute("aria-pressed", String(b === c)); });
        renderWeeks();
      }
      if (e.target.id === "toggle-all") {
        var all = document.querySelectorAll("details.week"), anyClosed = Array.prototype.some.call(all, function (d) { return !d.open; });
        Array.prototype.forEach.call(all, function (d) { d.open = anyClosed; });
        e.target.textContent = anyClosed ? "Collapse all" : "Expand all";
      }
    });
    $("#show-commits").addEventListener("change", function (e) { wk.commits = e.target.checked; renderWeeks(); });
    $("#show-unmerged").addEventListener("change", function (e) { wk.unmerged = e.target.checked; renderWeeks(); });
    $("#show-empty").addEventListener("change", function (e) { wk.empty = e.target.checked; renderWeeks(); });
  }
})();
