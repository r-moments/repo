(function() {
    "use strict";

    var panel = document.getElementById("rm-dep-stat");

    if (!panel) return;

    var packageID = panel.getAttribute("data-package");
    var fallbackVersion = panel.getAttribute("data-version");

    var snapshot = null;
    var live = false;
    var running = false;
    var lastLanguage = "";

    function language() {
        var classes = " " + document.body.className + " ";

        if (classes.indexOf(" english ") !== -1) {
            return "en";
        }

        if (classes.indexOf(" en ") !== -1) {
            return "en";
        }

        if (document.documentElement.lang === "en") {
            return "en";
        }

        return "ru";
    }

    function tr(ru,en) {
        return language() === "en" ? en : ru;
    }

    function put(id,value) {
        var node = document.getElementById(id);

        if (node) {
            node.textContent = value;
        }
    }

    function currentVersion() {
        var node = document.getElementById("package-version");

        if (node) {
            var value = node.textContent.replace(
                /^\s+|\s+$/g,""
            );

            if (value) return value;
        }

        return fallbackVersion;
    }

    function validate(data) {
        if (!data ||
            data.schema_version !== 1 ||
            data.source !== "github-releases" ||
            data.complete === false ||
            (data.pending && data.pending.length) ||
            !Array.isArray(data.assets) ||
            typeof data.collected_at !== "string") {
            return false;
        }

        var sum = 0;
        var seen = {};

        for (var i = 0; i < data.assets.length; i++) {
            var a = data.assets[i];

            if (typeof a.package !== "string" ||
                typeof a.version !== "string" ||
                typeof a.asset_id !== "number" ||
                typeof a.downloads !== "number" ||
                !isFinite(a.downloads) ||
                a.downloads < 0 ||
                Math.floor(a.downloads) !== a.downloads ||
                seen["a:" + a.asset_id]) {
                return false;
            }

            seen["a:" + a.asset_id] = true;
            sum += a.downloads;
        }

        return sum === data.total_downloads;
    }

    function accept(data) {
        if (!validate(data)) return false;

        if (snapshot) {
            if (data.collected_at < snapshot.collected_at) {
                return false;
            }

            var previous = {};

            for (var i = 0; i < snapshot.assets.length; i++) {
                var old = snapshot.assets[i];

                previous["a:" + old.asset_id] =
                    old.downloads;
            }

            for (i = 0; i < data.assets.length; i++) {
                var a = data.assets[i];

                var count = previous["a:" + a.asset_id];

                if (typeof count === "number" &&
                    a.downloads < count) {
                    return false;
                }
            }
        }

        snapshot = data;

        return true;
    }

    function render() {
        var total = 0;
        var versionTotal = 0;
        var found = false;
        var versionFound = false;
        var version = currentVersion();

        if (snapshot) {
            for (var i = 0; i < snapshot.assets.length; i++) {
                var a = snapshot.assets[i];

                if (a.package !== packageID) continue;

                found = true;
                total += a.downloads;

                if (a.version === version) {
                    versionFound = true;
                    versionTotal += a.downloads;
                }
            }
        }

        put("rm-dep-total",found ? total : "\u2014");

        put(
            "rm-dep-version",
            versionFound ? versionTotal : "\u2014"
        );

        put("rm-dep-version-label",version);

        var status = snapshot
            ? (
                live
                ? "Live Statistics"
                : tr(
                    "Резервный снимок",
                    "Fallback snapshot"
                  )
              ) + " \u00b7 " +
              snapshot.collected_at.substring(0,16)
                  .replace("T"," ") + " UTC"
            : tr(
                "Статистика недоступна",
                "Statistics unavailable"
              );

        put("rm-dep-status",status);

        var nodes = panel.querySelectorAll(
            "[data-stat-ru]"
        );

        for (var j = 0; j < nodes.length; j++) {
            nodes[j].textContent =
                nodes[j].getAttribute(
                    "data-stat-" + language()
                );
        }
    }

    function request(url,callback) {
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

            try {
                xhr.abort();
            } catch(e) {}
        },15000);

        xhr.onreadystatechange = function() {
            if (finished || xhr.readyState !== 4) return;

            if (xhr.status !== 200) {
                finish(null);
                return;
            }

            var data = null;

            try {
                data = JSON.parse(xhr.responseText);
            } catch(e) {}

            finish(data);
        };

        try {
            xhr.open("GET",url,true);
            xhr.send(null);
        } catch(e) {
            finish(null);
        }
    }

    function refreshLive() {
        if (running) return;

        running = true;

        request(
            "https://raw.githubusercontent.com/" +
            "r-moments/repo/statistics/latest.json?_=" +
            new Date().getTime(),
            function(data) {
                live = accept(data);
                running = false;
                render();
            }
        );
    }

    request(
        "../../statistics/data.json",
        function(data) {
            if (data && data.latest) {
                accept(data.latest);
            }

            render();
            refreshLive();
        }
    );

    setInterval(refreshLive,300000);

    setInterval(function() {
        var current = language();

        if (current !== lastLanguage) {
            lastLanguage = current;
        }

        render();
    },1500);

    render();
})();
