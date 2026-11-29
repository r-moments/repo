var lang = "ru";
var theme = "dark";

try {
    lang = localStorage.getItem("rm-lang") || "ru";
    theme = localStorage.getItem("rm-theme") || "dark";
} catch(e) {}

function save(key, value) {
    try { localStorage.setItem(key, value); } catch(e) {}
}

function applyTheme() {
    document.body.className = theme === "light" ? "light" : "";
    document.getElementById("theme").innerHTML =
        theme === "light" ? "&#9790;" : "&#9728;";
}

function toggleTheme() {
    theme = theme === "dark" ? "light" : "dark";
    save("rm-theme", theme);
    applyTheme();
}

function applyLanguage() {
    document.documentElement.lang = lang;
    var nodes = document.querySelectorAll("[data-ru]");
    for(var i=0;i<nodes.length;i++){
        nodes[i].textContent = nodes[i].getAttribute("data-"+lang);
    }
    renderPackages();
}

function toggleLanguage() {
    lang = lang === "ru" ? "en" : "ru";
    save("rm-lang", lang);
    applyLanguage();
}

function copyURL() {
    var input = document.getElementById("repoURL");
    if (!input) return;

    var value = input.value;

    function notify(success) {
        alert(success ?
            (lang === "ru" ?
                "Ссылка скопирована в буфер обмена" :
                "Link copied to clipboard") :
            (lang === "ru" ?
                "Нажмите и удерживайте адрес, затем выберите Копировать." :
                "Touch and hold the address, then select Copy."));
    }

    function fallback() {
        var copied = false;

        try {
            input.focus();
            input.select();

            if (input.setSelectionRange) {
                input.setSelectionRange(0, value.length);
            }

            copied = document.execCommand("copy");
        } catch(e) {}

        notify(copied);
    }

    if (navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function") {
        try {
            navigator.clipboard.writeText(value).then(
                function() { notify(true); },
                function() { fallback(); }
            );
        } catch(e) {
            fallback();
        }
    } else {
        fallback();
    }
}


function renderPackages() {
    var root = document.getElementById("packages");
    root.innerHTML = "";

    var items = window.RM_LATEST_PACKAGES ||
                window.RM_PACKAGES || [];

    if (!items.length) {
        root.textContent = lang === "ru" ?
            "Приложения пока отсутствуют." :
            "No applications yet.";
        return;
    }

    function localURL(url) {
        var base = "https://r-moments.github.io/repo/";
        if (url && url.indexOf(base) === 0) {
            return url.substring(base.length);
        }
        return "";
    }

    for (var i = 0; i < items.length; i++) {
        var p = items[i];

        var box = document.createElement("div");
        box.className = "package";

        var iconURL = localURL(p.Icon);

        if (iconURL) {
            var icon = document.createElement("img");
            icon.src = iconURL;
            icon.className = "rm-package-icon";
            icon.alt = "";
            box.appendChild(icon);
        }

        var name = document.createElement("strong");
        name.textContent = p.Name || p.Package;
        box.appendChild(name);

        var version = document.createElement("small");
        version.textContent =
            p.Version + " | " + p.Architecture;
        box.appendChild(version);

        var desc = document.createElement("p");
        desc.textContent = p.Description || "";
        box.appendChild(desc);

        var depiction = localURL(p.Depiction);

        if (depiction) {
            var details = document.createElement("a");
            details.href = depiction;
            details.className = "rm-details";
            details.textContent = lang === "ru" ?
                "Подробнее" : "Details";
            box.appendChild(details);
        }

        var download = document.createElement("a");
        download.href = p.Filename;
        download.textContent = lang === "ru" ?
            "Скачать DEB" : "Download DEB";

        box.appendChild(download);
        root.appendChild(box);
    }
}

applyTheme();
applyLanguage();
