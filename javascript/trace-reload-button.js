/**
 * Shared IMDB iframe "Open in Browser" + Reload button
 * Used by all trace.tpl templates
 */
document.addEventListener("DOMContentLoaded", function () {

    const debug = false;
    function log(...args) {
        if (debug) {
            console.log(...args);
        }
    }
    
    const iframe = document.getElementById("inlineFrameIMDB");
    const openBtn = document.querySelector("#actions a[target='_blank']");
    const reloadBtn = document.querySelector("#actions a.submit");

    let currentImdbUrl = "";

    log("my_ReloadButton_trace-buttons.js loaded");
    log("my_ReloadButton_iframe =", iframe);
    log("my_ReloadButton_openBtn =", openBtn);
    log("my_ReloadButton_reloadBtn =", reloadBtn);
 
    function updateButtons() {
        try {
            const fullUrl = iframe.contentWindow.location.href;
            const match = fullUrl.match(/videodburl=([^&]+)/);
            log("my_ReloadButton_fullUrl =", fullUrl);
            log("my_ReloadButton_match=", match);
                        
            if (!match) {
                log("my_ReloadButton_No videodburl found");
                return;
            }

            let imdbUrl = decodeURIComponent(match[1]);

            // IMDb search pages store q and ref_ as separate parameters
            if (imdbUrl.endsWith("/find")) {
                const qMatch = fullUrl.match(/[?&]q=([^&]+)/);
                const refMatch = fullUrl.match(/[?&]ref_=([^&]+)/);
                log("my_qMatch =", qMatch);
                log("my_refMatch =", refMatch);
                
                if (qMatch) {
                    imdbUrl += "?q=" + decodeURIComponent(qMatch[1]);

                    if (refMatch) {
                        imdbUrl += "&ref_=" + decodeURIComponent(refMatch[1]);
                    }
                }
            }
            currentImdbUrl = imdbUrl;
            log("my_ReloadButton_currentImdbUrl =", currentImdbUrl);
                        
            if (openBtn) {
                openBtn.href = imdbUrl;
                openBtn.textContent = imdbUrl;
            }

        } catch (e) {
            log("my_ReloadButton_updateButtons ERROR:", e);
        }
    }

    if (iframe) {
        iframe.addEventListener("load", function () {
            log("my_ReloadButton_iframe load event");
            updateButtons();
        });
    }

    if (reloadBtn) {
        reloadBtn.addEventListener("click", function (e) {
            e.preventDefault();

            log("my_ReloadButton_Reload clicked");
            log("my_ReloadButton_Reload URL =", currentImdbUrl);
            
            if (!currentImdbUrl) {
                log("my_ReloadButton_No currentImdbUrl available");
                return;
            }

            const spinner = document.getElementById("iframeSpinner");
            log("my_ReloadButton_spinner =", spinner);
            
            if (spinner) {
                spinner.textContent = "Getting Requested Page…";
                spinner.style.display = "flex";
            }

            const reloadUrl =
                "trace.php?iframe=2&videodburl=" +
                encodeURIComponent(currentImdbUrl) +
                "&videodbreload=1";
            log("my_ReloadButton_iframe.src =", reloadUrl);
            
            iframe.src = reloadUrl;
        });
    }

});
