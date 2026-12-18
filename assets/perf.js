/* Weekly performance pages (data: P.perf from projects/<slug>.perf.json).
 *   perf.html?p=<slug>&w=<monday>         one week: metrics + step-by-step optimizations
 *   perf.html?p=<slug>&a=<monday>&b=<monday>  compare two weeks (a = before, b = after)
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
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(iso, withYear) {
    var p = iso.split("-");
    return MONTHS[+p[1] - 1] + " " + (+p[2]) + (withYear ? ", " + p[0] : "");
  }
  function weekRange(start, end) { return fmtDate(start) + " – " + fmtDate(end, true); }
  function num(v, unit) {
    if (v == null) return '<span class="muted" title="Not reported by the source">—</span>';
    var d = Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 10 ? 2 : 3;
    return esc((+v).toFixed(d).replace(/\.?0+$/, "")) + (unit ? '<span class="unit"> ' + unit + "</span>" : "");
  }

  /* metric definitions: lower is better for latency, higher for throughput */
  var METRICS = [
    { key: "ttft_ms", label: "TTFT", unit: "ms", better: "lower" },
    { key: "tpot_ms", label: "TPOT", unit: "ms", better: "lower" },
    { key: "qps_total", label: "QPS total", unit: "req/s", better: "higher" },
    { key: "qps_per_gpu", label: "QPS / GPU", unit: "req/s", better: "higher" }
  ];
  function pct(before, after) { return before ? (after / before - 1) * 100 : null; }
  /* delta badge: arrow + signed % + word, colour only as reinforcement */
  function delta(p, better) {
    if (p == null || isNaN(p)) return "";
    var flat = Math.abs(p) < 0.5;
    var good = flat ? null : (better === "lower" ? p < 0 : p > 0);
    var cls = flat ? "flat" : good ? "good" : "bad";
    var arrow = flat ? "≈" : p < 0 ? "▼" : "▲";
    var word = flat ? "flat" : good ? "better" : "worse";
    return '<span class="delta ' + cls + '" title="' + word + '"><span aria-hidden="true">' + arrow + "</span> " +
      (p > 0 ? "+" : p < 0 ? "−" : "") + Math.abs(p).toFixed(1) + '%<span class="sr-only"> (' + word + ")</span></span>";
  }

  $("#theme-toggle").addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("fde-theme", root.dataset.theme); } catch (e) {}
  });

  var q = new URLSearchParams(location.search);
  var slug = q.get("p") || "";
  if (!/^[a-z0-9-]+$/.test(slug)) return fail("No project selected.");
  var sealed = !!(window.FDE_GATE && window.FDE_SEALED);
  var path = sealed ? window.FDE_GATE.dataFile(slug) : Promise.resolve("projects/" + slug + ".js");
  path.then(function (src) {
    var s = document.createElement("script");
    s.src = src + "?t=" + Date.now();
    s.onload = function () {
      var data = sealed ? window.FDE_GATE.unseal(window.FDE_SEALED) : Promise.resolve(window.FDE_PROJECT);
      data.then(function (d) { d ? render(d) : fail("Project data is empty."); }, function (e) { fail(e.message); });
    };
    s.onerror = function () { fail("No page found for project “" + slug + "”."); };
    document.head.appendChild(s);
  }, function (e) { fail(e.message); });

  function fail(msg) {
    $("#main").innerHTML = '<p class="empty">' + esc(msg) + ' <a href="index.html">Back to overview</a></p>';
  }

  function render(P) {
    var projUrl = "project.html?p=" + encodeURIComponent(P.slug);
    var selfUrl = function (qs) { return "perf.html?p=" + encodeURIComponent(P.slug) + "&" + qs; };
    $("#updated").textContent = "Data updated " + P.generated;
    if (!P.perf) {
      $("#main").innerHTML = crumbs() + '<p class="empty">No weekly performance data for this project yet. ' +
        '<a href="' + projUrl + '">Back to the project page</a></p>';
      return;
    }
    var PW = P.perf.weeks;
    var primary = P.perf.primary || [];
    var weekList = P.weeks.map(function (w) { return w.start; }).sort();             // every page week
    var dataWeeks = Object.keys(PW).filter(function (k) { return PW[k].results.length; }).sort();
    var endOf = function (start) {
      var w = P.weeks.filter(function (x) { return x.start === start; })[0];
      return w ? w.end : (PW[start] && PW[start].end) || start;
    };

    function crumbs(extra) {
      return '<nav class="crumbs" aria-label="Breadcrumb"><a href="index.html#card-' + esc(P.slug) + '">Overview</a>' +
        '<span aria-hidden="true">/</span><a href="' + projUrl + '">' + esc(P.customer + " · " + P.project + " · " + P.title) + "</a>" +
        '<span aria-hidden="true">/</span><span>' + (extra || "Performance") + "</span></nav>";
    }
    function prChip(src, withTitle) {
      if (!src) return "";
      var key = String(src[0]).toLowerCase() + "#" + src[1], pr = P.prIndex[key];
      var repo = P.trackedRepos.filter(function (r) { return r.name.toLowerCase() === String(src[0]).toLowerCase(); })[0];
      var name = repo ? repo.name : src[0];
      var isCommit = typeof src[1] === "string";      // ["sglang", "a512ebfa2"] = commit on the tracked branch
      var url = pr ? pr.url : repo ? "https://github.com/" + repo.repo + (isCommit ? "/commit/" : "/pull/") + src[1] : "#";
      var open = pr && pr.status === "open";
      return '<a class="src-chip" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(name) +
        (isCommit ? ' <code>' + esc(src[1].slice(0, 7)) + "</code>" : " #" + esc(src[1])) +
        (open ? ' <span class="badge-mini">' + esc(pr.status) + "</span>" : "") + "</a>" +
        (withTitle && pr ? ' <span class="pr-title">' + esc(pr.title) + "</span>" : "");
    }
    function sortResults(rs) {
      return rs.slice().sort(function (x, y) {
        var px = primary.indexOf(x.key), py = primary.indexOf(y.key);
        return (px < 0 ? 99 : px) - (py < 0 ? 99 : py);
      });
    }
    function configCell(r) {
      var c = r.config, bits = [];
      if (c.requests) bits.push(c.requests + " requests");
      if (r.stat && r.stat !== "mean") bits.push(r.stat);
      if (c.note) bits.push(c.note);
      return '<th scope="row"><span class="cfg">' + esc(r.label) + "</span>" +
        (primary.indexOf(r.key) >= 0 ? ' <span class="tracked" title="Tracked configuration">tracked</span>' : "") +
        (bits.length ? '<span class="cfg-note">' + rich(bits.join(" · ")) + "</span>" : "") + "</th>";
    }
    function resultsTable(week, caption) {
      var rs = sortResults(week.results);
      return '<div class="table-scroll"><table class="perf-table"><caption class="sr-only">' + esc(caption) + "</caption>" +
        '<thead><tr><th scope="col">Test configuration</th>' + METRICS.map(function (m) {
          return '<th scope="col" class="num">' + m.label + ' <span class="unit">(' + m.unit + ")</span></th>";
        }).join("") + "</tr></thead><tbody>" + rs.map(function (r) {
          return "<tr>" + configCell(r) + METRICS.map(function (m) { return '<td class="num">' + num(r[m.key]) + "</td>"; }).join("") + "</tr>";
        }).join("") + "</tbody></table></div>";
    }
    function sourceLine(week) {
      if (!week.source) return "";
      var pr = P.prIndex[String(week.source[0]).toLowerCase() + "#" + week.source[1]];
      return '<p class="perf-source">Metrics from ' + prChip(week.source, true) +
        (pr && pr.status === "open" ? ' <span class="warn-note">Not merged yet: numbers reflect the open PR.</span>' : "") +
        "</p>";
    }
    /* kernel benchmark table (week.bench): rows = kernels / backends, columns = shapes or cases.
       A value is a number, a text range ("202.9 – 208.7") or null; the best number per column is marked. */
    function benchHtml(b) {
      var cols = b.columns || [], rows = b.rows || [], lower = b.better === "lower";
      var best = cols.map(function (_, i) {
        var vs = rows.map(function (r) { return r.values[i]; }).filter(function (v) { return typeof v === "number"; });
        return b.better && vs.length > 1 ? (lower ? Math.min.apply(null, vs) : Math.max.apply(null, vs)) : null;
      });
      var cell = function (v, i) {
        if (v == null) return '<td class="num"><span class="muted" title="Not reported by the source">—</span></td>';
        var top = typeof v === "number" && v === best[i];
        return '<td class="num' + (top ? " best" : "") + '"' + (top ? ' title="Best in this column"' : "") + ">" +
          esc(v) + (top ? ' <span class="best-mark" aria-label="best">★</span>' : "") + "</td>";
      };
      return '<div class="bench"><h3 class="bench-title">' + rich(b.title || "Kernel benchmark") +
        (b.unit ? ' <span class="unit">(' + esc(b.unit) + (b.better ? ", " + (lower ? "lower" : "higher") + " is better" : "") + ")</span>" : "") + "</h3>" +
        (b.source ? '<p class="perf-source">Numbers from ' + prChip(b.source, true) + "</p>" : "") +
        '<div class="table-scroll"><table class="perf-table bench-table"><caption class="sr-only">' + esc(b.title || "Kernel benchmark") + "</caption>" +
        '<thead><tr><th scope="col">' + esc(b.row_label || "Kernel / backend") + "</th>" +
        cols.map(function (c) { return '<th scope="col" class="num">' + rich(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (r) {
          return '<tr><th scope="row"><span class="cfg">' + rich(r.name) + "</span>" +
            (r.note ? '<span class="cfg-note">' + rich(r.note) + "</span>" : "") + "</th>" + r.values.map(cell).join("") + "</tr>";
        }).join("") + "</tbody></table></div>" +
        (b.notes ? '<p class="fine">' + rich(b.notes) + "</p>" : "") + "</div>";
    }
    /* one step effect -> "case: TTFT a → b ms (Δ) · TPOT ... · QPS ..." */
    function effectHtml(e) {
      var parts = [];
      [["ttft", "TTFT", "ms", "lower"], ["tpot", "TPOT", "ms", "lower"], ["qps", "QPS", "req/s", "higher"]].forEach(function (m) {
        var pair = e[m[0]], p = e[m[0] + "_pct"];
        if (pair) parts.push(m[1] + " " + num(pair[0]) + " → " + num(pair[1], m[2]) + " " + delta(p != null ? p : pct(pair[0], pair[1]), m[3]));
        else if (p != null) parts.push(m[1] + " " + delta(p, m[3]));
      });
      if (e.other) parts.push(esc(e.other));
      return '<li><span class="cfg">' + esc(e.case) + "</span> " + parts.join('<span class="sep"> · </span>') + "</li>";
    }
    function stepsHtml(steps, startIndex) {
      if (!steps.length) return '<p class="muted">No optimization PRs or commits recorded for this week.</p>';
      return '<ol class="steps" start="' + (startIndex || 1) + '">' + steps.map(function (s) {
        return '<li class="step' + (s.status === "open" ? " step-open" : "") + '"><div class="step-head">' + prChip(s.source) +
          ' <span class="step-title">' + rich(s.title) + "</span></div>" +
          (s.effects && s.effects.length ? '<ul class="effects">' + s.effects.map(effectHtml).join("") + "</ul>" : "") +
          (s.note ? '<p class="step-note">' + rich(s.note) + "</p>" : "") + "</li>";
      }).join("") + "</ol>";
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
    function compareForm(a, b, cls) {
      if (dataWeeks.length < 2) return "";
      var opts = function (sel) {
        return dataWeeks.map(function (k) { return '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">Week of " + fmtDate(k, true) + "</option>"; }).join("");
      };
      return '<form class="perf-compare' + (cls ? " " + cls : "") + '" id="cmp-form"><span class="perf-compare-label">Compare performance</span>' +
        '<label><span class="sr-only">Before week</span><select name="a">' + opts(a) + "</select></label>" +
        '<span aria-hidden="true">→</span><label><span class="sr-only">After week</span><select name="b">' + opts(b) + "</select></label>" +
        '<button class="btn primary" type="submit">Compare</button></form>';
    }
    function wireCompare() {
      var f = $("#cmp-form");
      if (!f) return;
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var a = f.a.value, b = f.b.value;
        if (a === b) return;
        if (a > b) { var t = a; a = b; b = t; }
        location.href = selfUrl("a=" + a + "&b=" + b);
      });
    }

    var w = q.get("w"), a = q.get("a"), b = q.get("b");
    if (a && b) return renderCompare(a < b ? a : b, a < b ? b : a);
    if (!w) w = dataWeeks[dataWeeks.length - 1];
    return renderWeek(w);

    /* ---------------- one week ---------------- */
    function renderWeek(start) {
      var week = PW[start] || { results: [], steps: [], source: null };
      var end = endOf(start);
      document.title = "Performance · week of " + fmtDate(start, true) + " · " + P.title + " · PRC FDE";
      var i = weekList.indexOf(start);
      var prev = weekList.slice(0, Math.max(i, 0)).reverse().filter(function (k) { return PW[k]; })[0];
      var next = weekList.slice(i + 1).filter(function (k) { return PW[k]; })[0];
      var pageWeek = P.weeks.filter(function (x) { return x.start === start; })[0];
      var prs = pageWeek ? pageWeek.items.filter(function (it) { return it.kind === "pr"; }) : [];

      var html = crumbs("Week of " + fmtDate(start, true)) +
        '<section class="hero perf-hero"><div><p class="eyebrow">Weekly performance</p>' +
        "<h2>" + esc(weekRange(start, end)) + "</h2>" +
        '<p class="hero-model">' + esc(P.project + " · " + P.title) + (P.platform ? " · " + esc(P.platform) : "") + "</p></div>" +
        '<nav class="week-nav" aria-label="Weeks">' +
          (prev ? '<a class="btn" href="' + selfUrl("w=" + prev) + '">← ' + fmtDate(prev) + "</a>" : "") +
          '<a class="btn" href="' + "project.html?p=" + encodeURIComponent(P.slug) + '#wk-title">All weeks</a>' +
          (next ? '<a class="btn" href="' + selfUrl("w=" + next) + '">' + fmtDate(next) + " →</a>" : "") +
        "</nav></section>";

      html += '<section aria-labelledby="m-title"><div class="section-head"><h2 id="m-title">Benchmark results</h2></div>';
      if (week.results.length) {
        html += sourceLine(week) + resultsTable(week, "Benchmark results for the week of " + fmtDate(start, true)) +
          '<p class="fine">Values are the “after” numbers of the source PR or commit (means unless noted). QPS / GPU = QPS total ÷ GPUs (TP size). ' +
          "“—” = not reported by that source.</p>";
      } else if (!(week.bench || []).length) {
        html += '<div class="empty-card"><p><strong>No benchmark metrics in this week’s PRs or commits.</strong></p>' +
          "<p>None of the week’s PRs or commits for this model reports TTFT, TPOT or QPS, so the performance data is left empty.</p>" +
          (prs.length ? '<ul class="plain">' + prs.map(function (it) {
            return "<li>" + esc(it.repo) + " #" + esc(it.number) + " · " + esc(it.title) + "</li>";
          }).join("") + "</ul>" : "") + "</div>";
      }
      html += (week.bench || []).map(benchHtml).join("") + "</section>";

      html += '<section aria-labelledby="s-title"><div class="section-head"><h2 id="s-title">Step-by-step optimizations this week</h2>' +
        '<span class="muted">In merge order; each change is measured against its own baseline</span></div>' +
        stepsHtml(week.steps || []) + "</section>";

      if (week.notes) html += '<p class="notes">' + rich(week.notes) + "</p>";
      if (dataWeeks.length > 1) {
        var pair = comparePair(dataWeeks, P.perf.weeks, dataWeeks.indexOf(start) >= 0 ? start : null);
        html += compareForm(pair[0], pair[1], "bottom");
      }
      $("#main").innerHTML = html;
      wireCompare();
      footer();
    }

    /* ---------------- compare two weeks ---------------- */
    function renderCompare(A, B) {
      var wa = PW[A], wb = PW[B];
      if (!wa || !wb) return fail("No performance data for one of the selected weeks.");
      document.title = "Performance · " + fmtDate(A) + " vs " + fmtDate(B, true) + " · " + P.title + " · PRC FDE";
      var byKey = function (w) { var m = {}; w.results.forEach(function (r) { m[r.key] = r; }); return m; };
      var ka = byKey(wa), kb = byKey(wb);
      var common = sortResults(wb.results).filter(function (r) { return ka[r.key]; }).map(function (r) { return r.key; });

      var html = crumbs("Compare " + fmtDate(A) + " → " + fmtDate(B, true)) +
        '<section class="hero perf-hero"><div><p class="eyebrow">Performance comparison</p>' +
        "<h2>Week of " + esc(fmtDate(A, true)) + " → week of " + esc(fmtDate(B, true)) + "</h2>" +
        '<p class="hero-model">' + esc(P.project + " · " + P.title) + "</p></div></section>" + compareForm(A, B);

      /* side by side: before | after */
      html += '<div class="compare-cols">' +
        '<section class="compare-col before" aria-labelledby="before-title"><h2 id="before-title"><span class="side-tag">Before</span> ' +
          '<a href="' + selfUrl("w=" + A) + '">' + esc(weekRange(A, endOf(A))) + "</a></h2>" + sourceLine(wa) + resultsTable(wa, "Before") + "</section>" +
        '<section class="compare-col after" aria-labelledby="after-title"><h2 id="after-title"><span class="side-tag">After</span> ' +
          '<a href="' + selfUrl("w=" + B) + '">' + esc(weekRange(B, endOf(B))) + "</a></h2>" + sourceLine(wb) + resultsTable(wb, "After") + "</section>" +
        "</div>";

      /* deltas on configurations measured in both weeks */
      html += '<section aria-labelledby="d-title"><div class="section-head"><h2 id="d-title">Change on matching test configurations</h2></div>';
      if (common.length) {
        html += '<div class="table-scroll"><table class="perf-table delta-table"><thead><tr><th scope="col">Test configuration</th>' +
          METRICS.map(function (m) { return '<th scope="col" class="num">' + m.label + "</th>"; }).join("") + "</tr></thead><tbody>" +
          common.map(function (k) {
            var x = ka[k], y = kb[k];
            return "<tr>" + configCell(y) + METRICS.map(function (m) {
              var v0 = x[m.key], v1 = y[m.key];
              return '<td class="num">' + (v0 != null && v1 != null
                ? num(v0) + " → " + num(v1) + "<br>" + delta(pct(v0, v1), m.better)
                : '<span class="muted">—</span>') + "</td>";
            }).join("") + "</tr>";
          }).join("") + "</tbody></table></div>";
      } else {
        html += '<p class="warn-note">These two weeks share no test configuration (TP, MTP, concurrency, input/output length), ' +
          "so their absolute numbers are not directly comparable. Use the optimizations below.</p>";
      }
      html += "</section>";

      /* key optimizations between the weeks: steps of weeks after A up to B */
      var between = Object.keys(PW).filter(function (k) { return k > A && k <= B; }).sort();
      var steps = [];
      between.forEach(function (k) { (PW[k].steps || []).forEach(function (s) { steps.push({ week: k, s: s }); }); });
      var scored = steps.map(function (x) {
        var best = null;
        (x.s.effects || []).forEach(function (e) {
          [["ttft", "TTFT", "lower"], ["tpot", "TPOT", "lower"], ["qps", "QPS", "higher"]].forEach(function (m) {
            var p = e[m[0] + "_pct"] != null ? e[m[0] + "_pct"] : e[m[0]] ? pct(e[m[0]][0], e[m[0]][1]) : null;
            if (p == null) return;
            var gain = m[2] === "lower" ? -p : p;
            if (!best || gain > best.gain) best = { gain: gain, p: p, metric: m[1], better: m[2], e: e };
          });
        });
        return { week: x.week, s: x.s, best: best };
      });
      var bullets = [];
      common.forEach(function (k) {
        var x = ka[k], y = kb[k], parts = [];
        METRICS.slice(0, 3).forEach(function (m) {
          if (x[m.key] != null && y[m.key] != null)
            parts.push(m.label + " " + num(x[m.key]) + " → " + num(y[m.key], m.unit) + " " + delta(pct(x[m.key], y[m.key]), m.better));
        });
        if (parts.length) bullets.push("<strong>" + esc(y.label) + ":</strong> " + parts.join('<span class="sep"> · </span>'));
      });
      var top = scored.filter(function (x) { return x.best && x.best.gain >= 2; })
        .sort(function (x, y) { return y.best.gain - x.best.gain; }).slice(0, 5);
      top.forEach(function (x) {
        bullets.push(prChip(x.s.source) + " " + rich(x.s.title) + " — " + x.best.metric + " " + delta(x.best.p, x.best.better) +
          ' <span class="muted">(' + esc(x.best.e.case) + ", week of " + fmtDate(x.week) + ")</span>");
      });
      var unmeasured = scored.filter(function (x) { return !x.best; }).length;
      bullets.push(steps.length + " optimization step" + (steps.length === 1 ? "" : "s") + " recorded between the two weeks" +
        (unmeasured ? " (" + unmeasured + " without a benchmark)" : "") + ".");

      html += '<section aria-labelledby="k-title"><div class="section-head"><h2 id="k-title">Key optimizations between the two weeks</h2>' +
        '<span class="muted">Largest single-step gains first; each % is against that step’s own baseline</span></div>' +
        '<ul class="key-points">' + bullets.map(function (t) { return "<li>" + t + "</li>"; }).join("") + "</ul>" +
        '<details class="all-steps"><summary>All optimization steps, week by week</summary>' +
        between.map(function (k) {
          return (PW[k].steps || []).length ? '<h3><a href="' + selfUrl("w=" + k) + '">' + esc(weekRange(k, endOf(k))) + "</a></h3>" + stepsHtml(PW[k].steps) : "";
        }).join("") + "</details></section>";

      $("#main").innerHTML = html;
      wireCompare();
      footer();
    }

    function footer() {
      $("#footer").innerHTML = "Generated " + esc(P.generated) + " from <code>projects/" + esc(P.slug) +
        ".perf.json</code>: per week, the latest PR (SGLang first; commits where the branch has no PRs) that reports benchmark metrics for this model. " +
        "See <code>scripts/perf_candidates.py</code>.";
    }
  }
})();
