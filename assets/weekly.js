/* Weekly report page: renders projects/weekly-report.js (window.FDE_WEEKLY, built by
 * scripts/build_project_pages.py from projects/reports/weekly.json, the perf steps and
 * the PR / commit history of the tracked branches).
 *
 *   weekly.html                   every week, newest first; each week can be folded
 *   weekly.html?c=<customer>      only that customer
 *   weekly.html#w-<monday>        open and jump to one week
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
  function plain(s) { return String(s || "").replace(/`([^`]+)`/g, "$1"); }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? u : null; }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmt(iso, year) { var p = iso.split("-"); return MONTHS[+p[1] - 1] + " " + (+p[2]) + (year ? ", " + p[0] : ""); }
  /* "Dec 14 – Dec 20, 2026"; the first year is shown only when the week crosses New Year */
  function weekLabel(w) { return fmt(w.start, w.start.slice(0, 4) !== w.end.slice(0, 4)) + " – " + fmt(w.end, true); }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }

  $("#theme-toggle").addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("fde-theme", root.dataset.theme); } catch (e) {}
  });

  function fail(msg) {
    $("#main").innerHTML = '<p class="empty">' + esc(msg) + ' <a href="index.html">Back to overview</a></p>';
  }

  // Published (encrypted) build: assets/gate.js unlocks the data and maps the name to
  // an opaque file; the local build loads projects/weekly-report.js directly.
  var NAME = "weekly-report";
  var sealed = !!(window.FDE_GATE && window.FDE_SEALED);
  var path = sealed ? window.FDE_GATE.dataFile(NAME) : Promise.resolve("projects/" + NAME + ".js");
  path.then(function (src) {
    var s = document.createElement("script");
    s.src = src + "?t=" + Date.now();
    s.onload = function () {
      var data = sealed ? window.FDE_GATE.unseal(window.FDE_SEALED) : Promise.resolve(window.FDE_WEEKLY);
      data.then(function (d) { d && d.weeks ? render(d) : fail("Weekly report data is empty."); },
                function (e) { fail(e.message); });
    };
    s.onerror = function () { fail("No weekly report found. Run scripts/build_project_pages.py."); };
    document.head.appendChild(s);
  }, function (e) { fail(e.message); });

  /* "SGLang PR #126 (merged)" - the state always comes with its word, never colour alone */
  function refText(r) {
    return r.label + (r.status === "merged" || r.status === "open" ? " (" + r.status + ")" : r.status === "unknown" ? " (not found)" : "");
  }
  function chip(r) {
    var u = safeUrl(r.url), cls = "src-chip" + (r.status === "open" ? " open" : "");
    return u ? '<a class="' + cls + '" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(refText(r)) + "</a>"
             : '<span class="' + cls + '">' + esc(refText(r)) + "</span>";
  }
  /* plain text: "SGLang PR #136, #138 (merged)" - neighbours of one repo and state share the label */
  function refsText(refs) {
    var out = [], last = null;
    refs.forEach(function (r) {
      var m = /^(.*? (?:PR|commit)) (\S+)$/.exec(r.label), head = m ? m[1] : r.label, id = m ? m[2] : "";
      if (last && last.head === head && last.status === r.status) last.ids.push(id);
      else { last = { head: head, status: r.status, ids: [id] }; out.push(last); }
    });
    return out.map(function (g) {
      return refText({ label: g.head + " " + g.ids.join(", "), status: g.status });
    }).join("; ");
  }

  function render(D) {
    $("#updated").textContent = "Data updated " + D.generated;
    var customers = [];
    D.weeks.forEach(function (w) { w.customers.forEach(function (c) { if (customers.indexOf(c.name) === -1) customers.push(c.name); }); });
    var q0 = new URLSearchParams(location.search);
    var state = { customer: customers.indexOf(q0.get("c")) !== -1 ? q0.get("c") : "" };
    var openWeeks = {};                                   // folded state survives a filter change
    D.weeks.slice(0, 2).forEach(function (w) { openWeeks[w.start] = true; });
    var hashWeek = /^#w-(\d{4}-\d\d-\d\d)$/.exec(location.hash);
    if (hashWeek) openWeeks[hashWeek[1]] = true;

    function projectName(p) { return p.project + (p.model ? " · " + p.model : ""); }
    function visible(w) {
      return w.customers.filter(function (c) { return !state.customer || c.name === state.customer; });
    }

    function projectHtml(w, p) {
      var h = '<article class="wr-project"><div class="wr-project-head">' +
        '<a class="wr-name" href="project.html?p=' + encodeURIComponent(p.slug) + '">' + esc(projectName(p)) + "</a>" +
        (p.perf ? '<a class="perf-btn" href="perf.html?p=' + encodeURIComponent(p.slug) + "&w=" + w.start + '">Performance →</a>' : "") +
        (p.curated ? "" : '<span class="wr-auto" title="No written summary for this week yet: the text is taken from the per-PR performance steps">from PR data</span>') +
        "</div>";
      if (p.headline) h += '<p class="wr-headline">' + rich(p.headline) + "</p>";
      h += p.items.map(function (it) {
        return '<p class="wr-item">' + rich(it.text) + (it.refs.length ? ' <span class="src-list">' + it.refs.map(chip).join("") + "</span>" : "") + "</p>";
      }).join("");
      if (!p.items.length && !p.headline) h += '<p class="wr-none">No measured optimization recorded for this week.</p>';
      if (p.others.length) {
        h += '<details class="wr-others"' + (p.items.length ? "" : " open") + "><summary>" + plural(p.others.length, "other update") + " (not summarized)</summary><ul>" +
          p.others.map(function (o) { return "<li>" + chip(o) + esc(o.title) + "</li>"; }).join("") + "</ul></details>";
      }
      return h + "</article>";
    }

    function weekHtml(w) {
      var cs = visible(w);
      if (!cs.length) return "";
      var ps = [].concat.apply([], cs.map(function (c) { return c.projects; }));
      /* a PR of a shared branch can be on several project pages: count it once */
      var seen = {}, merged = 0, open = 0, commits = 0;
      ps.forEach(function (p) {
        [].concat.apply(p.others, p.items.map(function (it) { return it.refs; })).forEach(function (r) {
          if (!r.url || seen[r.url]) return;
          seen[r.url] = true;
          if (r.status === "merged") merged++; else if (r.status === "open") open++; else if (r.status === "commit") commits++;
        });
      });
      var counts = [plural(ps.length, "project")];
      if (merged) counts.push(plural(merged, "merged PR"));
      if (open) counts.push(plural(open, "open PR"));
      if (commits) counts.push(plural(commits, "commit"));
      return '<details class="week wr-week" id="w-' + w.start + '" data-week="' + w.start + '"' + (openWeeks[w.start] ? " open" : "") + ">" +
        '<summary><span class="wr-label">' + esc(weekLabel(w)) + "</span>" +
        (w.current ? '<span class="wr-progress">In progress</span>' : "") +
        '<span class="wk-count">' + esc(counts.join(" · ")) + "</span></summary>" +
        '<div class="wr-body"><div class="wr-tools"><button type="button" class="btn" data-copy="' + w.start + '">Copy as text</button></div>' +
        '<ul class="wr-customers">' + cs.map(function (c) {
          return '<li class="wr-customer"><h3>' + esc(c.name) + "</h3>" + c.projects.map(function (p) { return projectHtml(w, p); }).join("") + "</li>";
        }).join("") + "</ul></div></details>";
    }

    /* the week in the layout of a report mail: label, "* customer", then one paragraph per item */
    function weekText(w) {
      var lines = [weekLabel(w)];
      visible(w).forEach(function (c) {
        lines.push("* " + c.name);
        c.projects.forEach(function (p) {
          if (!p.items.length && !p.headline) return;
          lines.push(projectName(p));
          if (p.headline) lines.push(plain(p.headline), "");
          p.items.forEach(function (it) {
            lines.push(plain(it.text) + (it.refs.length ? " " + refsText(it.refs) : ""), "");
          });
        });
      });
      return lines.join("\n").replace(/\n+$/, "\n");
    }
    function copy(text, btn) {
      var done = function (ok) {
        btn.textContent = ok ? "Copied ✓" : "Copy failed";
        setTimeout(function () { btn.textContent = "Copy as text"; }, 1600);
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
        return;
      }
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove(); done(ok);
    }

    $("#main").innerHTML =
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Overview</a><span>/</span><span>Weekly report</span></nav>' +
      '<div class="wr-head"><div><h2>Weekly report</h2>' +
      "<p>Optimization PRs and commits of each week with their measured effect, by customer and project. " +
      "PR state is live; the written summaries are updated every Thursday.</p></div></div>" +
      '<div class="filters wr-filters"><div class="chips" role="group" aria-label="Filter by customer">' +
      [""].concat(customers).map(function (c) {
        return '<button type="button" class="chip" data-customer="' + esc(c) + '">' + esc(c || "All customers") + "</button>";
      }).join("") + '</div><span class="spacer"></span><button type="button" class="btn" id="toggle-all"></button></div>' +
      '<div id="weeks" class="weeks"></div>';
    $("#footer").innerHTML = "Generated " + esc(D.generated) + " by <code>scripts/build_project_pages.py</code> from " +
      "<code>projects/reports/weekly.json</code>, the weekly performance data and the GitHub history of the tracked branches." +
      (D.since ? " Weeks before " + esc(fmt(D.since, true)) + " are listed from the per-PR performance data." : "");

    var box = $("#weeks"), toggle = $("#toggle-all");
    function allOpen() {
      var ds = box.querySelectorAll("details.wr-week");
      return ds.length && [].every.call(ds, function (d) { return d.open; });
    }
    function draw() {
      var html = D.weeks.map(weekHtml).join("");
      box.innerHTML = html || '<p class="empty">No weekly updates for this customer.</p>';
      [].forEach.call(document.querySelectorAll(".wr-filters .chip"), function (b) {
        b.setAttribute("aria-pressed", String(b.dataset.customer === state.customer));
      });
      toggle.textContent = allOpen() ? "Collapse all" : "Expand all";
      var p = new URLSearchParams();
      if (state.customer) p.set("c", state.customer);
      var qs = p.toString();
      try { history.replaceState(null, "", "weekly.html" + (qs ? "?" + qs : "") + location.hash); } catch (e) {}
    }
    draw();

    document.querySelector(".wr-filters").addEventListener("click", function (ev) {
      var b = ev.target.closest(".chip");
      if (b) { state.customer = b.dataset.customer; draw(); }
    });
    toggle.addEventListener("click", function () {
      var open = !allOpen();
      D.weeks.forEach(function (w) { openWeeks[w.start] = open; });
      draw();
    });
    box.addEventListener("toggle", function (ev) {       // toggle does not bubble: listen in the capture phase
      var d = ev.target;
      if (d.classList && d.classList.contains("wr-week")) {
        openWeeks[d.dataset.week] = d.open;
        toggle.textContent = allOpen() ? "Collapse all" : "Expand all";
      }
    }, true);
    box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-copy]");
      if (!b) return;
      var w = D.weeks.filter(function (x) { return x.start === b.dataset.copy; })[0];
      if (w) copy(weekText(w), b);
    });
    function jump() {
      var m = /^#w-(\d{4}-\d\d-\d\d)$/.exec(location.hash), el = m && document.getElementById("w-" + m[1]);
      if (el) { el.open = true; el.scrollIntoView(); }
    }
    window.addEventListener("hashchange", jump);
    jump();
  }
})();
