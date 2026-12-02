// imdb-fetch-linux-headless.mjs — Full Chromium, no persistent profile (working version)

import { fileURLToPath } from "url";
import { dirname } from "path";
import { chromium } from "playwright-core";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.error("FETCHER STARTED:", __filename);

// Force system-install mode (this is what worked earlier)
process.env.PLAYWRIGHT_BROWSERS_PATH = "0";

// Chromium path provided by wrapper
const CHROMIUM_PATH = process.env.PW_CHROMIUM_PATH;
if (!CHROMIUM_PATH) {
    console.error("ERROR: PW_CHROMIUM_PATH not set");
    process.exit(1);
}

const urlArg = process.argv[2];
console.error("[DEBUG]-url:", urlArg);

function output(ok,
         html,
         wafDetected,
         error,
         graphqlData = []
)
{
    console.log(JSON.stringify({
                ok,
                html,
                wafDetected,
                error,
                graphqlData
                })
    );
}

if (!urlArg) {
    output(false, 
           null, 
           false, 
           "No URL provided");
    process.exit(1);
}

async function safePageContent(page)
{
    for (let i = 1; i <= 5; i++)
    {
        try
        { return await page.content();}
        catch (err)
        {
            console.error("[CONTENT ERROR] " + err.message);
            if (!err.message.includes('page is navigating'))
            {throw err;}
            console.error("[CONTENT RETRY] attempt=" + attempt);
            await page.waitForTimeout(1000);
        }
    }
}

(async () => {
    const scriptStart = performance.now();
    let browser;

    try {
        // Browser Launch (full Chromium)
        const launchStart = performance.now();
        browser = await chromium.launch({
            headless: true,
            executablePath: CHROMIUM_PATH,
            args: [
                '--disable-blink-features=AutomationControlled',
                '--disable-dev-shm-usage',
                '--no-sandbox'
            ]
        });
        console.error("[TIMING] Browser launch:", performance.now() - launchStart, "ms");

        // Context + Page
        const contextStart = performance.now();
        const context = await browser.newContext({
            userAgent:
                'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123 Safari/537.36',
            locale: 'en-US',
            extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' }
        });

        await context.addInitScript(() => {
            Object.defineProperty(navigator, 'webdriver', { get: () => false });
        });

        const page = await context.newPage();
        console.error("[TIMING] Context + page creation:", performance.now() - contextStart, "ms");

        const needGraphqlData = urlArg.toLowerCase().includes('/fullcredits');
        const graphqlData = [];
        let lastGraphqlActivity = Date.now();
        const pendingCategories = new Set();
        // ONLY ENABLE GRAPHQL CAPTURE FOR FULLCREDITS   
        if (needGraphqlData)
        {
            page.on('response', async response =>
            {
                try
                {
                    const responseUrl = response.url();

                    if (!responseUrl.includes('operationName=TitleCreditPaginationV2WithLocale'))
                    {return;}

                    const json = await response.json();

                    graphqlData.push({url: responseUrl,
                                      status: response.status(),
                                      body: json}
                    );

                    const hasNextPage = json?.data?.title?.creditsV2?.pageInfo?.hasNextPage;

                    const endCursor = json?.data?.title?.creditsV2?.pageInfo?.endCursor;

                    const total = json?.data?.title?.creditsV2?.total;

                    // Extract category from URL variables
                    const urlObj =  new URL(responseUrl);

                    const variables = JSON.parse(decodeURIComponent(urlObj.searchParams.get('variables')));

                    const category = variables?.category || 'UNKNOWN';

                    // Track category completion
                    if (hasNextPage === true)
                    {
                        pendingCategories.add(category);
                    }
                    else if (hasNextPage === false)
                    {
                        pendingCategories.delete(category);
                    }

                    const now = Date.now();
                    const gap = graphqlData.length > 1 ? now - lastGraphqlActivity : 0;

                    lastGraphqlActivity = now;
                    console.error("[GRAPHQL GAP] " + gap + 'ms');

                    const after = variables?.after || '';
                    
                    console.error('[GRAPHQL] ' + graphqlData.length +
                                  ' total='+ total +
                                  ' hasNextPage=' + hasNextPage +
                                  ' pending=' + pendingCategories.size +
                                  ' category=' + category +
                                  ' after="' + (after || '') + '"' +
                                  ' endCursor="' + (endCursor || '') + '"'
                    );
                }
                catch (e)
                {
                    console.error('[GRAPHQL ERROR] ' + e.message);
                }
            });
        }

        // -------------------------
        // Navigation + Retry
        // -------------------------
        let html = "";
        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                console.error(`[TIMING] goto() attempt ${attempt} started`);
                const start = performance.now();

                await page.goto(urlArg, {
                    timeout: 90000,
                    waitUntil: 'domcontentloaded'
                });

                console.error(`[TIMING] goto() attempt ${attempt} duration:`, performance.now() - start, "ms");
                break;

            } catch (err) {
                console.error(`[TIMING] goto() attempt ${attempt} FAILED`);
                if (attempt === 3) throw err;
                await page.waitForTimeout(2000);
            }
        }

        // -------------------------
        // WAF Wait #1
        // -------------------------
        console.error("[TIMING] WAF wait #1 started");
        await page.waitForTimeout(5000);

        // First content extraction
        html = await safePageContent(page);
        console.error("[TIMING] page.content() #1");

        // -------------------------
        // WAF Wait #2 (conditional)
        // -------------------------
        if (html.includes("challenge") || html.includes("waf")) {
            console.error("[TIMING] WAF wait #2 started");
            await page.waitForTimeout(5000);
            html = await safePageContent(page);
            console.error("[TIMING] page.content() #2");
        }

        // wait for getting full credits
        if (needGraphqlData)
        {
            console.error('[WAITING FOR GRAPHQL]');
            const contentStart3 = performance.now();
            const waitStart = Date.now();
            const graphqlWaitStart = Date.now();

            while (true)
            {
                await page.waitForTimeout(3000); // await 3 secs as nas slow

                const idleMs = graphqlData.length > 0 ? Date.now() - lastGraphqlActivity : 0;
                const maxWaitMs = Date.now() - graphqlWaitStart;
                
                console.error('[GRAPHQL CHECK] Count=' + graphqlData.length +
                              ' Pending=' + pendingCategories.size +
                              ' Idle=' + idleMs
                );

                // Case 1: No GraphQL ever arrived.
                if (graphqlData.length === 0 &&
                    Date.now() - waitStart > 10000
                )
                {
                    console.error('[NO GRAPHQL DETECTED]');
                    break;
                }

                // Case 2: GraphQL arrived and all pagination complete.
                if (graphqlData.length > 0 &&
                    pendingCategories.size === 0 &&
                    idleMs >= 5000
                )
                {break;}

                // Safety timeout 30 sec (30000) . and error
                 if ( pendingCategories.size > 0 &&
                    idleMs > 60000)
                {
                    throw new Error('GRAPHQL STALLED timeout');
                }
                if (maxWaitMs >= 300000)
                {throw new Error('GRAPHQL TIMEOUT');}
            }

            console.error('[GRAPHQL QUIET WAIT END] Count=' + graphqlData.length +
                          ' Pending=' + pendingCategories.size);

            if (pendingCategories.size > 0)
            {
                throw new Error('GraphQL ended with pending categories' +
                                ' Pending=' + pendingCategories.size);}
            
            console.error("[TIMING] WAITING FOR GRAPHQL:" + ( performance.now() - contentStart3).toFixed(2), "ms");
        }

        const wafDetected = html.includes("AwsWafIntegration");
        
        console.error("[TIMING] TOTAL fetcher runtime:", performance.now() - scriptStart, "ms");

        output(true,
               html,
               wafDetected,
               null,
               graphqlData
        );

    } catch (err) {
        console.error("[TIMING] TOTAL fetcher runtime (FAILED):", performance.now() - scriptStart, "ms");
        output(false, null, false, err.message || String(err));

    } finally {
        if (browser) await browser.close();
    }
})();
