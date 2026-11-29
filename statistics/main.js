(function() {
    "use strict";

    var snapshot = null;
    var live = false;
    var running = false;
    var lastLanguage = "";

    function language() {
        try {
            return localStorage.getItem("rm-lang") === "en"
                ? "en" : "ru";
        } catch(e) {
            return document.documentElement.lang === "en"
                ? "en" : "ru";
        }
    }

    function tr(ru,en) {
        return language() === "en" ? en : ru;
    }

    function put(id,value) {
        var node = document.getElementById(id);
        if (node) node.textContent = value;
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

    function packageFromLink(link) {
        var href = link.getAttribute("href") || "";

        var match =
            /(?:^|\/)depictions\/([a-z0-9][a-z0-9.+-]+)\/(?:index\.html)?(?:[?#].*)?$/.exec(href);

        return match ? match[1] : null;
    }

    function renderCards() {
        var root = document.getElementById("packages");

        if (!root) return;

        var counts = {};
        var i;

        if (snapshot) {
            for (i = 0; i < snapshot.assets.length; i++) {
                var a = snapshot.assets[i];
                var key = "p:" + a.package;

                counts[key] =
                    (counts[key] || 0) + a.downloads;
            }
        }

        var links = root.getElementsByTagName("a");

        for (i = 0; i < links.length; i++) {
            var pid = packageFromLink(links[i]);

            if (!pid) continue;

            var link = links[i];
            var node = link.parentNode;
            var card = null;

            while (node && node !== root) {
                if (node.parentNode === root) {
                    card = node;
                    break;
                }

                node = node.parentNode;
            }

            if (!card) continue;

            var counter = card.querySelector(
                ".rm-app-downloads"
            );

            if (!counter) {
                counter = document.createElement("span");
                counter.className = "rm-app-downloads";

                link.parentNode.insertBefore(counter,link);
            }

            var count = counts["p:" + pid];

            counter.textContent = tr(
                "Скачиваний через GitHub: ",
                "GitHub downloads: "
            ) + (
                typeof count === "number"
                    ? count : "\u2014"
            );
        }
    }

    function render() {
        var packages =
            window.RM_LATEST_PACKAGES ||
            window.RM_PACKAGES ||
            [];

        var seen = {};
        var total = 0;

        for (var i = 0; i < packages.length; i++) {
            var key = "p:" + packages[i].Package;

            if (!seen[key]) {
                seen[key] = true;
                total++;
            }
        }

        put("rm-stat-apps",total);

        put(
            "rm-stat-total",
            snapshot ? snapshot.total_downloads : "\u2014"
        );

        var status = snapshot
            ? (
                live
                ? "Live Statistics"
                : tr("Резервный снимок","Fallback snapshot")
              ) + " \u00b7 " +
              snapshot.collected_at.substring(0,16)
                  .replace("T"," ") + " UTC"
            : tr(
                "Статистика недоступна",
                "Statistics unavailable"
              );

        put("rm-stat-status",status);

        var nodes = document.querySelectorAll(
            ".rm-stat-summary [data-ru]"
        );

        for (i = 0; i < nodes.length; i++) {
            nodes[i].textContent =
                nodes[i].getAttribute(
                    "data-" + language()
                );
        }

        renderCards();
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
            try { xhr.abort(); } catch(e) {}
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

    request("statistics/data.json",function(data) {
        if (data && data.latest) {
            accept(data.latest);
        }

        render();
        refreshLive();
    });

    setInterval(refreshLive,300000);

    setInterval(function() {
        var current = language();

        if (current !== lastLanguage) {
            lastLanguage = current;
            render();
        }

        renderCards();
    },1500);

    render();
})();
