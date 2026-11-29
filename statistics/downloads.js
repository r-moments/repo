(function() {
    "use strict";

    var snapshot = null;
    var running = false;

    function language() {
        try {
            return localStorage.getItem("rm-lang") === "en"
                ? "en" : "ru";
        } catch(e) {
            return "ru";
        }
    }

    function tr(ru,en) {
        return language() === "en" ? en : ru;
    }

    function valid(data) {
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

            if (!a ||
                typeof a.package !== "string" ||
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
        if (!valid(data)) return false;

        if (snapshot &&
            data.collected_at < snapshot.collected_at) {
            return false;
        }

        snapshot = data;

        return true;
    }

    function directPath(value) {
        return String(value || "")
            .replace(
                /^https:\/\/r-moments\.github\.io\/repo\//,
                ""
            )
            .replace(/^(\.\/)+/,"")
            .replace(/^\/repo\//,"");
    }

    function releaseURL(pkg) {
        if (!snapshot) return null;

        var filename = directPath(pkg.Filename);
        var parts = filename.split("/");
        var basename = parts[parts.length - 1];

        if (!/^debs\/[a-zA-Z0-9._+\/-]+\.deb$/.test(filename) ||
            /(^|\/)\.\.(\/|$)/.test(filename) ||
            !/^[a-z0-9][a-z0-9.+-]+$/.test(pkg.Package) ||
            !/^[a-f0-9]{64}$/.test(pkg.SHA256)) {
            return null;
        }

        var tag = pkg.Package + "-" + pkg.Version;

        var expected =
            "https://github.com/r-moments/repo/" +
            "releases/download/" +
            encodeURIComponent(tag) + "/" +
            encodeURIComponent(basename);

        var matches = [];

        for (var i = 0; i < snapshot.assets.length; i++) {
            var a = snapshot.assets[i];

            if (a.package === pkg.Package &&
                a.version === pkg.Version &&
                a.sha256 === pkg.SHA256 &&
                a.download_url === expected) {
                matches.push(a);
            }
        }

        return matches.length === 1 ? expected : null;
    }

    function render() {
        var root = document.getElementById("packages");

        if (!root) return;

        var packages =
            window.RM_LATEST_PACKAGES || [];

        var links = root.getElementsByTagName("a");

        for (var i = 0; i < links.length; i++) {
            var link = links[i];

            if (link.getAttribute("data-rm-direct-link")) {
                continue;
            }

            var original =
                link.getAttribute("data-rm-original") ||
                link.getAttribute("href") || "";

            for (var j = 0; j < packages.length; j++) {
                var pkg = packages[j];

                if (directPath(original) !==
                    directPath(pkg.Filename)) {
                    continue;
                }

                link.setAttribute(
                    "data-rm-original",original
                );

                var url = releaseURL(pkg);

                link.setAttribute(
                    "href",url || original
                );

                link.setAttribute(
                    "data-rm-download-mode",
                    url ? "release" : "direct"
                );

                link.title = url
                    ? tr(
                        "Скачивание через GitHub Releases",
                        "Download via GitHub Releases"
                      )
                    : tr(
                        "Прямое скачивание без статистики",
                        "Direct download without statistics"
                      );

                var note = link.nextSibling;

                if (!note ||
                    note.nodeType !== 1 ||
                    note.className !== "rm-download-note") {

                    note = document.createElement("span");
                    note.className = "rm-download-note";

                    link.parentNode.insertBefore(
                        note,link.nextSibling
                    );
                }

                note.textContent = url
                    ? tr(
                        "Учитываемое скачивание",
                        "Tracked download"
                      )
                    : tr(
                        "Прямая загрузка",
                        "Direct download"
                      );

                break;
            }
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
                accept(data);
                running = false;
                render();
            }
        );
    }

    request("statistics/history.json",function(data) {
        if (data && data.latest) {
            accept(data.latest);
        }

        render();
        refreshLive();
    });

    setInterval(render,1500);
    setInterval(refreshLive,300000);

    render();
})();
