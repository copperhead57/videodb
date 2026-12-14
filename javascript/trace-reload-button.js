/**
 * Shared IMDB iframe "Open in Browser" + Reload button
 * Used by all trace.tpl templates
 */

document.addEventListener("DOMContentLoaded", function () {
    const iframe = document.getElementById("inlineFrameIMDB");
    const openBtn = document.querySelector("#actions a[target='_blank']");
    const reloadBtn = document.querySelector("#actions a.submit");
    //console.log("my_iframe=" + iframe);
    //console.log("my_openBtn=" + openBtn);
    //console.log("my_reloadBtn=" + reloadBtn);

    function updateButtons() {
        try {
            const fullUrl = iframe.contentWindow.location.href;
            const match = fullUrl.match(/videodburl=([^&]+)/);
            //console.log("my_fullUrl=" + fullUrl);
            //console.log("my_match=" + match);

            if (!match) return;

            const imdbUrl = decodeURIComponent(match[1]);
            //console.log("my_imdbUrl=" + imdbUrl);

            openBtn.href = imdbUrl;
            openBtn.textContent = imdbUrl;

            reloadBtn.href = "trace.php?iframe=1&videodburl=" +
                             encodeURIComponent(imdbUrl) +
                             "&videodbreload=1";
            //console.log("my_openBtnHref=" + openBtn.href);
            //console.log("my_openBtn.TextContent=" + openBtn.textContent);
            //console.log("my_reloadBtnHref=" + reloadBtn.href);

        } catch (e) {
            // IMDb cross-origin → ignore
            console.log("updateButtons ERROR:", e);
        }
    }

    iframe.addEventListener("load", updateButtons);
});
