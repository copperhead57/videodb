// imdb-fetch-linux-nas-headless.cjs — ARM64‑Optimized Linux Playwright Fetcher (Headless, for Docker)
const trace = [];
function logTrace(msg)
{
    trace.push(msg);
}

logTrace("FETCHER STARTED INSIDE DOCKER:" + __filename);

process.env.NODE_PATH = '/app/node_modules';
require('module').Module._initPaths();

const { chromium } = require('playwright-core');
const { performance } = require('node:perf_hooks');
const url = process.argv[2];

logTrace("[DEBUG]-url:" + url);

if (!url) {
    output(false, null, false, "No URL provided");
    process.exit(1);
}

const needGraphqlData = url.toLowerCase().endsWith('/fullcredits');
logTrace("[DEBUG] needGraphqlData: " + needGraphqlData);
        
function output(
    ok,
    html,
    wafDetected,
    error,
    graphqlData = null,
    trace = null
    ) {
    console.log(
        JSON.stringify({
            ok,
            html,
            wafDetected,
            error,
            graphqlData,
            trace
        })
    );
}

async function safePageContent(page)
{
    for (let attempt = 1; attempt <= 5; attempt++)
    {
        try
        {
            return await page.content();
        }
        catch (err)
        {
            
            logTrace('[CONTENT ERROR] ' + err.message);
          
            if (!err.message.includes('page is navigating'))
            {throw err;}

            logTrace('[CONTENT RETRY] attempt=' + attempt);

            await page.waitForTimeout(1000);
        }
    }

    throw new Error('page.content retries exhausted');
}

(async () => {
    const scriptStart = performance.now();
    let browser;

    try {
        // Browser Launch Timing
        const launchStart = performance.now();
        browser = await chromium.launch({
            headless: true,
            args: [
                '--disable-blink-features=AutomationControlled',
                '--disable-dev-shm-usage',
                '--no-sandbox'
            ]
        });
        logTrace("[TIMING] Browser launch:" + ( performance.now() - launchStart).toFixed(2), "ms");

        // Context Creation Timing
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
        
        // ONLY ENABLE GRAPHQL CAPTURE FOR FULLCREDITS      
        const graphqlData = [];
        let lastGraphqlActivity = Date.now();
        const pendingCategories = new Set();

        if (needGraphqlData)
        {
            page.on('response', async response =>
            {
                try
                {
                    const responseUrl = response.url();
                    if (!responseUrl.includes('operationName=TitleCreditPaginationV2WithLocale'))
                    {return;}

                    const contentType = response.headers()['content-type'] || '';

                    if (!contentType.includes('application/json'))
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
                    logTrace('[GRAPHQL GAP] ' + gap + 'ms');

                    const after = variables?.after || '';
                    logTrace('[GRAPHQL] ' + graphqlData.length +
                             ' total=' + total +
                             ' hasNextPage=' + hasNextPage +
                             ' pending=' + pendingCategories.size +
                             ' category=' + category +
                             ' after="' + (after || '') + '"' +
                             ' endCursor="' + (endCursor || '') + '"'
                    );
                }
                catch (e)
                {
                    logTrace('[GRAPHQL ERROR] ' + e.message);
                }
            });
        }        
        
        logTrace("[TIMING] Context + page creation:" + ( performance.now() - contextStart).toFixed(2), "ms");
        
         // Navigation + Retry Timing
        let lastError = null;

        for (let attempt = 1; attempt <= 3; attempt++) {
            try {logTrace(`[TIMING] goto() attempt ${attempt} started`);
                 const gotoStart = performance.now();

                 await page.goto(url, 
                                {timeout: 90000,
                                 waitUntil: 'domcontentloaded'}
                 );

                logTrace(`[TIMING] goto() attempt ${attempt} duration:` + ( performance.now() - gotoStart).toFixed(2), "ms");
                break;

            } catch (err) {
                logTrace(`[TIMING] goto() attempt ${attempt} FAILED after` + ( performance.now() - gotoStart).toFixed(2), "ms");

                lastError = err;
                if (attempt === 3) throw err;

                await page.waitForTimeout(2000);
            }
        }

        // WAF Wait #1
        logTrace("[TIMING] WAF wait #1 started");
        const wafStart1 = performance.now();
        await page.waitForTimeout(5000);
        logTrace("[TIMING] WAF wait #1 duration:" + ( performance.now() - wafStart1).toFixed(2), "ms");
        // Content Extraction #1
        const contentStart1 = performance.now();
        let html = await safePageContent(page);
        logTrace("[TIMING] page.content() #1:" + ( performance.now() - contentStart1).toFixed(2), "ms");

        // WAF Wait #2 (conditional)
        if (html.includes("waf") || html.includes("challenge")) {
            logTrace("[TIMING] WAF wait #2 started (WAF detected)");
            const wafStart2 = performance.now();
            await page.waitForTimeout(needGraphqlData?10000:5000);
//            await page.waitForTimeout(5000);
            logTrace("[TIMING] WAF wait #2 duration:" + ( performance.now() - wafStart2).toFixed(2), "ms");
            const contentStart2 = performance.now();
            html = await safePageContent(page);
            logTrace("[TIMING] page.content() #2:" + ( performance.now() - contentStart2).toFixed(2), "ms");
        }

        // wait for getting full credits
        if (needGraphqlData)
        {
            logTrace('[WAITING FOR GRAPHQL]');
            const contentStart3 = performance.now();
            const waitStart = Date.now();
            const graphqlWaitStart = Date.now();

            while (true)
            {
                await page.waitForTimeout(3000); // await 3 secs as nas slow

                const idleMs = graphqlData.length > 0 ? Date.now() - lastGraphqlActivity : 0;
                const maxWaitMs = Date.now() - graphqlWaitStart;
                
                logTrace('[GRAPHQL CHECK] Count=' + graphqlData.length +
                         ' Pending=' + pendingCategories.size +
                         ' Idle=' + idleMs
                );

                // Case 1: No GraphQL ever arrived.
                if (graphqlData.length === 0 &&
                    Date.now() - waitStart > 10000
                )
                {
                    logTrace('[NO GRAPHQL DETECTED]');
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

            logTrace('[GRAPHQL QUIET WAIT END] Count=' + graphqlData.length +
                     ' Pending=' + pendingCategories.size);

            if (pendingCategories.size > 0)
            {
                throw new Error('GraphQL ended with pending categories' +
                                ' Pending=' + pendingCategories.size);}
            
            logTrace("[TIMING] WAITING FOR GRAPHQL:" + ( performance.now() - contentStart3).toFixed(2), "ms");
        }

        const wafDetected = html.includes("AwsWafIntegration");

        // Total Runtime
        logTrace("[TIMING] TOTAL fetcher runtime:" + ( performance.now() - scriptStart).toFixed(2), "ms");

        output(true,
               html,
               wafDetected,
               null,
               graphqlData,
               trace
              );

    } catch (err) {
        logTrace("[TIMING] TOTAL fetcher runtime (FAILED):" + ( performance.now() - scriptStart).toFixed(2), "ms");

        output(false,
               null,
               false,
               err.message || String(err),
               null,
               trace
              );

    } finally {
        if (browser) await browser.close();
    }
})();
