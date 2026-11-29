var lang = "ru";
var theme = "dark";
var period = 0;
var bundle = null;
var liveMode = false;
var livePending = true;

try {
    lang = localStorage.getItem("rm-lang") || "ru";
    theme = localStorage.getItem("rm-theme") || "dark";
} catch(e) {}

if (lang !== "en") lang = "ru";
if (theme !== "light") theme = "dark";

function tr(ru, en) {
    return lang === "ru" ? ru : en;
}

function put(id, value) {
    var node = document.getElementById(id);
    if (node) node.textContent = value;
}

function saveSettings() {
    try {
        localStorage.setItem("rm-lang", lang);
        localStorage.setItem("rm-theme", theme);
    } catch(e) {}
}

function refresh() {
    document.body.className =
        theme === "light" ? "light" : "";

    document.documentElement.lang = lang;

    put("theme", theme === "light" ? "\u263e" : "\u2600");

    var nodes = document.querySelectorAll("[data-ru]");

    for (var i = 0; i < nodes.length; i++) {
        nodes[i].textContent =
            nodes[i].getAttribute("data-" + lang);
    }

    render();
}

function switchLanguage() {
    lang = lang === "ru" ? "en" : "ru";
    saveSettings();
    refresh();
}

function switchTheme() {
    theme = theme === "dark" ? "light" : "dark";
    saveSettings();
    refresh();
}

function setPeriod(value) {
    period = value;
    render();
}

function timestamp(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(value);

    if (!match) return NaN;

    return Date.UTC(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        Number(match[4]),
        Number(match[5]),
        Number(match[6])
    );
}

function complete(snapshot) {
    return snapshot.complete !== false &&
        (!snapshot.pending || !snapshot.pending.length);
}

function periodCount(days) {
    var latest = bundle.latest;
    var history = bundle.history;
    var cutoff = timestamp(latest.collected_at) -
        days * 86400000;

    var base = null;

    for (var i = 0; i < history.length; i++) {
        if (timestamp(history[i].collected_at) <= cutoff &&
            complete(history[i])) {
            base = history[i];
        }
    }

    if (!base || !complete(latest)) return "\u2014";

    var old = {};
    var current = {};
    var total = 0;
    var a;

    for (i = 0; i < base.assets.length; i++) {
        a = base.assets[i];
        old["a" + a.asset_id] = a.downloads;
    }

    for (i = 0; i < latest.assets.length; i++) {
        a = latest.assets[i];
        current["a" + a.asset_id] = a.downloads;
    }

    for (var key in old) {
        if (Object.prototype.hasOwnProperty.call(old, key)) {
            if (typeof current[key] !== "number" ||
                current[key] < old[key]) return "\u2014";

            total += current[key] - old[key];
        }
    }

    for (key in current) {
        if (Object.prototype.hasOwnProperty.call(current, key) &&
            typeof old[key] !== "number") {
            return "\u2014";
        }
    }

    return "\u2248" + total;
}

function row(root, name, subtitle, count, maximum, packageID) {
    var div = document.createElement("div");
    div.className = "stat-row";

    var value = document.createElement("span");
    value.className = "stat-count";
    value.textContent = count;
    div.appendChild(value);

    var icon = document.createElement("img");

    icon.className = "stat-app-icon";
    icon.alt = "";

    var icons = window.RM_STAT_ICONS || {};
    var iconURL = icons[packageID];

    icon.onerror = function() {
        this.onerror = null;
        this.src = "../Logo.png";
    };

    icon.src = iconURL || "../Logo.png";

    div.appendChild(icon);

    var title = document.createElement("strong");
    title.textContent = name;
    div.appendChild(title);

    var small = document.createElement("small");
    small.textContent = subtitle;
    div.appendChild(small);

    var track = document.createElement("div");
    track.className = "stat-track";

    var fill = document.createElement("div");
    fill.className = "stat-fill";
    fill.style.width =
        (maximum > 0 ? count / maximum * 100 : 0) + "%";

    track.appendChild(fill);
    div.appendChild(track);
    root.appendChild(div);
}

function renderRanking() {
    var assets = bundle.latest.assets;
    var groups = {};
    var items = [];
    var i;

    for (i = 0; i < assets.length; i++) {
        var a = assets[i];
        var key = "p:" + a.package;

        if (!groups[key]) {
            groups[key] = {
                name: a.name,
                packageID: a.package,
                count: 0,
                versions: 0
            };
            items.push(groups[key]);
        }

        groups[key].count += a.downloads;
        groups[key].versions++;
    }

    items.sort(function(a,b) {
        return b.count - a.count;
    });

    var root = document.getElementById("ranking");
    root.innerHTML = "";

    var max = items.length ? items[0].count : 0;

    for (i = 0; i < items.length; i++) {
        row(
            root,
            (i + 1) + ". " + items[i].name,
            tr("Версий: ", "Versions: ") + items[i].versions,
            items[i].count,
            max,
            items[i].packageID
        );
    }

    root = document.getElementById("versions");
    root.innerHTML = "";

    var versions = assets.slice(0);

    versions.sort(function(a,b) {
        return b.downloads - a.downloads;
    });

    max = versions.length ? versions[0].downloads : 0;

    for (i = 0; i < versions.length; i++) {
        row(
            root,
            versions[i].name,
            versions[i].version,
            versions[i].downloads,
            max,
            versions[i].package
        );
    }
}

function renderChart() {
    var canvas = document.getElementById("chart");

    if (!canvas.getContext) return;

    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var history = bundle.history;
    var end = timestamp(bundle.latest.collected_at);
    var cutoff = end - period * 86400000;
    var points = [];

    for (var i = 0; i < history.length; i++) {
        if (complete(history[i]) &&
            (!period || timestamp(history[i].collected_at) >= cutoff)) {
            points.push(history[i]);
        }
    }

    ctx.clearRect(0,0,600,250);

    if (points.length < 2) {
        put("chart-note", tr(
            "Недостаточно исторических данных",
            "Not enough historical data"
        ));
        return;
    }

    var max = 4;

    for (i = 0; i < points.length; i++) {
        max = Math.max(max, points[i].total_downloads);
    }

    var step = Math.max(1, Math.ceil(max / 4));
    max = step * 4;

    var start = timestamp(points[0].collected_at);
    var duration = Math.max(1, end - start);

    ctx.font = "13px Helvetica, Arial";
    ctx.fillStyle = theme === "light" ? "#777" : "#aaa";
    ctx.strokeStyle = theme === "light" ? "#ddd" : "#333";
    ctx.lineWidth = 1;

    for (i = 0; i <= 4; i++) {
        var y = 210 - i * 45;
        ctx.beginPath();
        ctx.moveTo(45,y);
        ctx.lineTo(580,y);
        ctx.stroke();
        ctx.fillText(String(i * step),4,y+4);
    }

    ctx.beginPath();

    for (i = 0; i < points.length; i++) {
        var x = 45 + 535 *
            (timestamp(points[i].collected_at) - start) / duration;

        y = 210 - 180 * points[i].total_downloads / max;

        if (i === 0) ctx.moveTo(x,y);
        else ctx.lineTo(x,y);
    }

    ctx.strokeStyle = theme === "light" ? "#a52125" : "#ef777b";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = theme === "light" ? "#a52125" : "#ef777b";

    for (i = 0; i < points.length; i++) {
        x = 45 + 535 *
            (timestamp(points[i].collected_at) - start) / duration;

        y = 210 - 180 * points[i].total_downloads / max;

        ctx.beginPath();
        ctx.arc(x,y,4,0,Math.PI*2,false);
        ctx.fill();
    }

    ctx.fillStyle = theme === "light" ? "#777" : "#aaa";
    ctx.textAlign = "left";
    ctx.fillText(points[0].collected_at.substring(0,16).replace("T"," "),45,235);
    ctx.textAlign = "right";
    ctx.fillText(points[points.length-1].collected_at.substring(0,16).replace("T"," "),580,235);
    ctx.textAlign = "left";

    put("chart-note", tr(
        "Накопленные скачивания. Время UTC.",
        "Cumulative downloads. UTC time."
    ));
}

function render() {
    var periods = [0,1,7,30];

    for (var i = 0; i < periods.length; i++) {
        document.getElementById("p" + periods[i]).className =
            periods[i] === period ? "active" : "";
    }

    if (!bundle) {
        put("status", tr(
            "Данные статистики недоступны",
            "Statistics unavailable"
        ));
        return;
    }

    put("total", complete(bundle.latest) ?
        bundle.latest.total_downloads : "\u2014");

    put("day", periodCount(1));
    put("week", periodCount(7));
    put("month", periodCount(30));

    put("updated", tr("Обновлено: ", "Updated: ") +
        bundle.latest.collected_at.substring(0,16).replace("T"," ") +
        " UTC");

    if (livePending) {
        put("status", tr(
            "Проверка актуальных данных...",
            "Checking live statistics..."
        ));
    } else if (liveMode) {
        put("status", tr(
            "Live Statistics — данные GitHub. Показатели периодов приблизительные.",
            "Live Statistics — GitHub data. Period counts are approximate."
        ));
    } else {
        put("status", tr(
            "Резервный снимок — актуальные данные недоступны.",
            "Fallback snapshot — live data unavailable."
        ));
    }

    renderRanking();
    renderChart();
}

function loadFallback() {
    var xhr = new XMLHttpRequest();

    xhr.onreadystatechange = function() {
        if (xhr.readyState !== 4) return;

        if (xhr.status === 200) {
            try {
                var data = JSON.parse(xhr.responseText);

                if (data.schema_version !== 1 ||
                    data.source !== "github-releases" ||
                    !data.latest || !data.history) {
                    throw new Error("Invalid statistics");
                }

                bundle = data;
            } catch(e) {
                bundle = null;
            }
        }

        refresh();
        loadLive();
    };

    try {
        xhr.open("GET","data.json",true);
        xhr.send(null);
    } catch(e) {
        refresh();
    }
}


function validateLive(data) {
    if (!data ||
        data.schema_version !== 1 ||
        data.source !== "github-releases" ||
        data.complete !== true ||
        !data.pending ||
        data.pending.length ||
        !Array.isArray(data.assets) ||
        !isFinite(timestamp(data.collected_at))) {
        return false;
    }

    var sum = 0;
    var seen = {};

    for (var i = 0; i < data.assets.length; i++) {
        var a = data.assets[i];

        if (typeof a.asset_id !== "number" ||
            typeof a.package !== "string" ||
            typeof a.name !== "string" ||
            typeof a.version !== "string" ||
            typeof a.downloads !== "number" ||
            !isFinite(a.downloads) ||
            a.downloads < 0 ||
            Math.floor(a.downloads) !== a.downloads ||
            seen["a" + a.asset_id]) {
            return false;
        }

        seen["a" + a.asset_id] = true;
        sum += a.downloads;
    }

    return sum === data.total_downloads;
}

function applyLive(data) {
    if (!validateLive(data)) return false;

    if (!bundle) {
        bundle = {
            schema_version: 1,
            source: "github-releases",
            latest: data,
            history: [data]
        };
        return true;
    }

    var old = bundle.latest;

    if (data.collected_at < old.collected_at) {
        return false;
    }

    var counts = {};

    for (var i = 0; i < old.assets.length; i++) {
        counts["a" + old.assets[i].asset_id] =
            old.assets[i].downloads;
    }

    for (i = 0; i < data.assets.length; i++) {
        var a = data.assets[i];
        var key = "a" + a.asset_id;

        if (typeof counts[key] === "number" &&
            a.downloads < counts[key]) {
            return false;
        }
    }

    if (data.collected_at > old.collected_at) {
        bundle.history.push(data);
    }

    bundle.latest = data;

    return true;
}

function loadLive() {
    livePending = true;

    var xhr = new XMLHttpRequest();
    var finished = false;

    function finish(success) {
        if (finished) return;

        finished = true;
        clearTimeout(timer);

        liveMode = success;
        livePending = false;

        refresh();
    }

    var timer = setTimeout(function() {
        finish(false);

        try {
            xhr.abort();
        } catch(e) {}
    }, 15000);

    xhr.onreadystatechange = function() {
        if (finished || xhr.readyState !== 4) return;

        if (xhr.status !== 200) {
            finish(false);
            return;
        }

        try {
            var data = JSON.parse(xhr.responseText);
            finish(applyLive(data));
        } catch(e) {
            finish(false);
        }
    };

    try {
        xhr.open(
            "GET",
            "https://raw.githubusercontent.com/r-moments/repo/statistics/latest.json?_=" +
            new Date().getTime(),
            true
        );

        xhr.send(null);
    } catch(e) {
        finish(false);
    }
}


var historySyncRunning = false;
var historySyncOK = false;
var historySyncCount = 0;

function historyRequest(url, callback) {
    var xhr = new XMLHttpRequest();
    var finished = false;

    function finish(data) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        callback(data);
    }

    var timer = setTimeout(function() {
        finish(null);
        try { xhr.abort(); } catch(e) {}
    }, 15000);

    xhr.onreadystatechange = function() {
        if (finished || xhr.readyState !== 4) return;

        if (xhr.status !== 200) {
            finish(null);
            return;
        }

        var data;

        try {
            data = JSON.parse(xhr.responseText);
        } catch(e) {
            finish(null);
            return;
        }

        finish(data);
    };

    try {
        xhr.open("GET", url, true);
        xhr.send(null);
    } catch(e) {
        finish(null);
    }
}

function validHistorySnapshot(data) {
    if (!data ||
        data.schema_version !== 1 ||
        data.source !== "github-releases" ||
        !Array.isArray(data.assets) ||
        !isFinite(timestamp(data.collected_at)) ||
        !complete(data)) {
        return false;
    }

    var copy = {};

    for (var key in data) {
        if (Object.prototype.hasOwnProperty.call(data,key)) {
            copy[key] = data[key];
        }
    }

    copy.complete = true;
    copy.pending = [];

    return validateLive(copy);
}

function mergeHistory(snapshots) {
    if (!bundle) return false;

    var all = bundle.history.concat(snapshots);
    all.push(bundle.latest);

    all.sort(function(a,b) {
        if (a.collected_at < b.collected_at) return -1;
        if (a.collected_at > b.collected_at) return 1;
        return 0;
    });

    var result = [];
    var seen = {};
    var counters = {};

    for (var i = 0; i < all.length; i++) {
        var item = all[i];

        if (!validHistorySnapshot(item)) continue;

        var key = "t:" + item.collected_at;

        if (seen[key]) continue;

        for (var j = 0; j < item.assets.length; j++) {
            var a = item.assets[j];
            var id = "a" + a.asset_id;

            if (typeof counters[id] === "number" &&
                a.downloads < counters[id]) {
                return false;
            }

            counters[id] = a.downloads;
        }

        seen[key] = true;
        result.push(item);
    }

    if (!result.length) return false;

    bundle.history = result;
    bundle.latest = result[result.length - 1];

    historySyncCount = result.length;

    return true;
}

function renderHistoryStatus() {
    var node = document.getElementById("history-status");

    if (!node) {
        node = document.createElement("p");
        node.id = "history-status";
        node.className = "muted";

        var status = document.getElementById("status");

        status.parentNode.insertBefore(
            node,
            status.nextSibling
        );
    }

    if (historySyncRunning) {
        node.textContent = tr(
            "Синхронизация истории...",
            "Synchronizing history..."
        );
    } else if (historySyncOK) {
        if (compactHistoryMode === "remote") {
            node.textContent = tr(
                "История синхронизирована. Снимков: ",
                "History synchronized. Snapshots: "
            ) + historySyncCount;
        } else {
            node.textContent = tr(
                "Локальная история. Снимков: ",
                "Local history. Snapshots: "
            ) + historySyncCount;
        }

        node.textContent += " | Compact History Engine";
    } else {
        node.textContent = tr(
            "Используется сохранённая история.",
            "Using saved history."
        );
    }
}


var compactHistoryMode = "";

function validateCompact(data) {
    if (!data ||
        data.schema_version !== 1 ||
        data.source !== "github-releases" ||
        !Array.isArray(data.history) ||
        !data.history.length ||
        !validHistorySnapshot(data.latest)) {
        return false;
    }

    var previous = "";
    var counters = {};
    var identities = {};

    for (var i = 0; i < data.history.length; i++) {
        var item = data.history[i];

        if (item && (
            item.complete === false ||
            (item.pending && item.pending.length)
        )) {
            continue;
        }

        if (!validHistorySnapshot(item)) {
            return false;
        }

        if (previous &&
            item.collected_at <= previous) {
            return false;
        }

        previous = item.collected_at;

        for (var j = 0; j < item.assets.length; j++) {
            var a = item.assets[j];
            var key = "a:" + a.asset_id;

            var identity =
                a.package + "|" +
                a.version + "|" +
                a.sha256;

            if (identities[key] &&
                identities[key] !== identity) {
                return false;
            }

            identities[key] = identity;

            if (typeof counters[key] === "number" &&
                a.downloads < counters[key]) {
                return false;
            }

            counters[key] = a.downloads;
        }
    }

    var last = data.history[data.history.length - 1];

    return (
        last.collected_at === data.latest.collected_at &&
        last.total_downloads === data.latest.total_downloads &&
        JSON.stringify(last.assets) ===
            JSON.stringify(data.latest.assets)
    );
}

function applyCompact(data) {
    if (!validateCompact(data)) return false;

    if (!bundle) return false;

    return mergeHistory(data.history);
}

function syncHistory() {
    if (historySyncRunning || !bundle) return;

    historySyncRunning = true;
    historySyncOK = false;

    renderHistoryStatus();

    var url =
        "https://raw.githubusercontent.com/" +
        "r-moments/repo/statistics/history.json?_=" +
        new Date().getTime();

    historyRequest(url,function(data) {
        if (applyCompact(data)) {
            compactHistoryMode = "remote";
            finishHistory(true);
            return;
        }

        historyRequest("history.json",function(local) {
            if (applyCompact(local)) {
                compactHistoryMode = "local";
                finishHistory(true);
            } else {
                compactHistoryMode = "";
                finishHistory(false);
            }
        });
    });
}

function finishHistory(success) {
    historySyncRunning = false;
    historySyncOK = success;

    refresh();
    renderHistoryStatus();
}

var originalRender = render;

render = function() {
    originalRender();
    renderHistoryStatus();
};

refresh();
loadFallback();

setTimeout(syncHistory, 3000);

setInterval(loadLive, 300000);
setInterval(syncHistory, 900000);
