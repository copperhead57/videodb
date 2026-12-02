// imdb-fetch-win-headless.mjs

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

console.error("[TIMING-1] Playwright loaded in", (performance.now() - t0).toFixed(1), "ms");

const url = process.argv[2];

console.error("[DEBUG] URL:", url);

if (!url) {
    output(false, null, false, "No URL provided");
    process.exit(1);
}

const needGraphqlData = url.toLowerCase().endsWith("/fullcredits");
console.error("[DEBUG] needGraphqlData:", needGraphqlData);

(async () => {
    let browser;
    let graphqlData = [];
    let lastGraphqlActivity = Date.now();
    const pendingCategories = new Set();

    try {
            console.error(
                "[DEBUG] Launching browser/context..."
            );

            const t2_start = performance.now();

            browser = await chromium.launch({
                headless: false,
                args: [
                    '--disable-blink-features=AutomationControlled',
                    '--disable-dev-shm-usage',
                    '--no-sandbox'
                ]
            });

            const context = await browser.newContext({
                userAgent:
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123 Safari/537.36',
                locale: 'en-US',
                extraHTTPHeaders: {
                    'Accept-Language': 'en-US,en;q=0.9'
                }
            });

            await context.addInitScript(() => {
                Object.defineProperty(
                    navigator,
                    'webdriver',
                    {
                        get: () => false
                    }
                );
        });
        
        console.error("[TIMING-2] Browser launched in", (performance.now() - t2_start).toFixed(1), "ms");

        const page = await context.newPage();

        // ONLY ENABLE GRAPHQL CAPTURE FOR FULLCREDITS when needed
        if (needGraphqlData) {
            page.on("response", async (response) => {
                try {
//                    for debugging only
//                    console.error("[RESPONSE]", response.url());
                    const responseUrl = response.url();
                    if (!responseUrl.includes('operationName=TitleCreditPaginationV2WithLocale'))
                        {return;}
                    const contentType = response.headers()["content-type"] || "";
                    if (!contentType.includes("application/json"))
                        {return;}
                    const json = await response.json();

                    graphqlData.push({url: responseUrl,
                                      status: response.status(),
                                      body: json}
                    );

                    const hasNextPage = json?.data?.title?.creditsV2?.pageInfo?.hasNextPage;
                    const endCursor = json?.data?.title?.creditsV2?.pageInfo?.endCursor;
                    const total = json?.data?.title?.creditsV2?.total;
                    const urlObj = new URL(responseUrl);
                    const variables = JSON.parse(decodeURIComponent(urlObj.searchParams.get("variables")));
                    const category = variables?.category || "UNKNOWN";

                    if (hasNextPage === true)
                        {pendingCategories.add(category);}
                    else if (hasNextPage === false)
                            {pendingCategories.delete(category);}

                    lastGraphqlActivity = Date.now();

                    const after = variables?.after || '';

                    console.error('[GRAPHQL] ' + graphqlData.length +
                                  ' total=' + total +
                                  ' hasNextPage=' + hasNextPage +
                                  ' pending=' + pendingCategories.size +
                                  ' category=' + category +
                                  ' after="' + after + '"' +
                                  ' endCursor="' + (endCursor || '') + '"'
                    );

                } catch (e) {
                    console.error("[GRAPHQL ERROR]", e.message);
                }
            });
        }

        const t3_start = performance.now();
        await page.goto(
            url,
            {
                waitUntil: "domcontentloaded",
                timeout: 90000
            }
        );

        await page.waitForLoadState('domcontentloaded');

        // Let IMDb hydrate
        await page.waitForTimeout(3000);


        console.error(
            "[TITLE]",
            await page.title()
        );

        console.error(
            "[URL]",
            page.url()
        );

        console.error("[TIMING-3] goto(networkidle) OK in", (performance.now() - t3_start).toFixed(1), "ms");

        await page.waitForTimeout(2000);
        const t4_start = performance.now();
        // WAF #1
        let html = await page.content();
        console.error("[TIMING-4] First HTML read in", (performance.now() - t4_start).toFixed(1), "ms");
       
        // Capture if all grapghql files have not been gotten
        if (needGraphqlData)
        {
            console.error("[WAITING FOR GRAPHQL]");
            const graphqlWaitStart = Date.now();
            
            while (true)
            {
                await page.waitForTimeout(1000);

                const idleMs = graphqlData.length > 0 ? Date.now() - lastGraphqlActivity: 0;
                const maxWaitMs = Date.now() - graphqlWaitStart;

                console.error('[GRAPHQL CHECK] Count=' + graphqlData.length +
                              ' Pending=' + pendingCategories.size +
                              ' Idle=' + idleMs
                );

                if (graphqlData.length > 0 &&
                    pendingCategories.size === 0 &&
                    idleMs >= 3000)
                {break;}

                if (pendingCategories.size > 0 &&
                    idleMs >= 60000)
                {throw new Error('GRAPHQL STALLED');}
                
                if (maxWaitMs >= 120000)
                {throw new Error('GRAPHQL TIMEOUT');}
            }

            console.error('[GRAPHQL QUIET WAIT END] Count=' + graphqlData.length +
                          ' Pending=' + pendingCategories.size
            );
        }

        await page.waitForTimeout(2000);
        const t4A_start = performance.now();
        // WAF2
        html = await page.content();
        console.error("[TIMING-4A] Second HTML read in", (performance.now() - t4A_start).toFixed(1), "ms");        
        
        const wafDetected = html.includes("AwsWafIntegration");

        console.error("[TIMING-5] Total runtime:", (performance.now() - t0).toFixed(1), "ms");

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
