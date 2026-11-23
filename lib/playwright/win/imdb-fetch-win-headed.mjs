// imdb-fetch-win-headed.mjs

import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.error("[DEBUG] Fetcher LOADED:", __filename);

function output(
    ok,
    html,
    wafDetected,
    error,
    graphqlData = null
) {
    console.log(JSON.stringify({
        ok,
        html,
        wafDetected,
        error,
        graphqlData
    }));
}

const require = createRequire(import.meta.url);

process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(
    __dirname,
    "pw",
    "node_modules",
    "playwright-core",
    ".local-browsers"
);

const t0 = performance.now();

console.error("[TIMING-0] Script start");

process.env.NODE_PATH = path.join(
    __dirname,
    "pw",
    "node_modules"
);

require("module").Module._initPaths();

const playwright = require("playwright");
const { chromium } = playwright;

console.error(
    "[TIMING-1] Playwright loaded in",
    (performance.now() - t0).toFixed(1),
    "ms"
);

const url = process.argv[2];

console.error("[DEBUG] URL:", url);

if (!url) {
    output(false, null, false, "No URL provided");
    process.exit(1);
}

const isFullCredits = url.toLowerCase().includes("/fullcredits");

console.error("[DEBUG] isFullCredits:", isFullCredits);

const profileDir = path.join(
    __dirname,
    "chrome-profile"
);

(async () => {

    let browser;
    let graphqlData = [];

    try {

        console.error(
            "[DEBUG] Launching persistent context..."
        );

        const t2_start = performance.now();

        browser = await chromium.launchPersistentContext(
            profileDir,
            {
                headless: false,
                viewport: {
                    width: 1280,
                    height: 900
                },
                args: [
                    "--start-maximized",
                    "--disable-blink-features=AutomationControlled"
                ],
                userAgent:
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
                    "AppleWebKit/537.36 (KHTML, like Gecko) " +
                    "Chrome/120.0.0.0 Safari/537.36"
            }
        );

        console.error(
            "[TIMING-2] Browser launched in",
            (performance.now() - t2_start).toFixed(1),
            "ms"
        );

        const page = await browser.newPage();

        //
        // ONLY ENABLE GRAPHQL CAPTURE FOR FULLCREDITS
        //
        if (isFullCredits) {

            page.on("response", async (response) => {

                try {
                    const responseUrl = response.url();
                    if (
                        !responseUrl.startsWith(
                            "https://caching.graphql.imdb.com/?operationName=TitleCreditPaginationV2WithLocale"
//                        !responseUrl.includes(
//                            "caching.graphql.imdb.com"
                        )
                    ) {
                        return;
                    }
                    const contentType =
                        response.headers()["content-type"] || "";
                    if (
                        !contentType.includes(
                            "application/json"
                        )
                    ) {
                        return;
                    }
                    const json = await response.json();
                    graphqlData.push({
                        url: responseUrl,
                        status: response.status(),
                        body: json
                    });

                    console.error(
                        "[GRAPHQL]",
                        graphqlData.length,
                        responseUrl
                    );

                } catch (e) {

                    console.error(
                        "[GRAPHQL ERROR]",
                        e.message
                    );

                }

            });

        }

        const t3_start = performance.now();

        console.error(
            "[DEBUG] goto(networkidle) start"
        );

        try {

            await page.goto(
                url,
                {
                    waitUntil: "networkidle",
                    timeout: 15000
                }
            );

            console.error(
                "[TIMING-3] goto(networkidle) OK in",
                (performance.now() - t3_start).toFixed(1),
                "ms"
            );

        } catch {

            console.error(
                "[DEBUG] retrying domcontentloaded..."
            );

            await page.goto(
                url,
                {
                    waitUntil: "domcontentloaded",
                    timeout: 15000
                }
            );
        }

        if (isFullCredits) {

            // allow graphql requests to finish
            await page.waitForTimeout(5000);

        } else {

            await page.waitForTimeout(2000);

        }

        const t4_start = performance.now();

        let html = await page.content();

        console.error(
            "[TIMING-4] First HTML read in",
            (performance.now() - t4_start).toFixed(1),
            "ms"
        );

        await page.waitForTimeout(2000);

        html = await page.content();

        const wafDetected =
            html.includes("AwsWafIntegration");

        console.error(
            "[TIMING-5] Total runtime:",
            (performance.now() - t0).toFixed(1),
            "ms"
        );

        output(
            true,
            html,
            wafDetected,
            null,
            graphqlData
        );

    } catch (err) {

        output(
            false,
            null,
            false,
            err.message,
            null
        );

    } finally {

        if (browser) {
            await browser.close();
        }

    }

})();
