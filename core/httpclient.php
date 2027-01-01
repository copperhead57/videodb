<?php
/**
 * HTTP client functions
 *
 * @todo    Encapsulate httpClient and Cache as separate classes
 *
 * @package Core
 * @author  Andreas Goetz   <cpuidle@gmx.de>
 * @author  Andreas Gohr    <a.gohr@web.de>
 * @author  Chinamann       <chinamann@users.sourceforge.net>
 * @version $Id: httpclient.php,v 1.21 2013/04/26 15:09:35 andig2 Exp $
 */

require_once 'core/cache.php';
require_once 'vendor/autoload.php';

use GuzzleHttp\Psr7 as Psr7;

/**
 * Reads a saved HTTP response from a cachefile.
 * If caching is globally disabled ($config['IMDBage'] <= 0), file is not loaded.
 *
 * @param   string $url URL of the cached response
 * @return  mixed       HTTP Response, false on errors
 */
function getHTTPcache($url)
{
    global $config;

    if (@$config['cache_pruning'])
    {
        $cache_file = cache_get_filename($url, CACHE_HTML);
        cache_prune_folder(dirname($cache_file).'/', $config['IMDBage']);
    }

    return cache_get($url, CACHE_HTML, $config['IMDBage'], true);
}

/**
 * Saves a HTTP resonse to a cachefile
 * If caching is globally disabled ($config['IMDBage'] <= 0), file is not saved.
 *
 * @param  string $url  URL of the response
 * @param  mixed  $resp HTTP Response
 */
function putHTTPcache($url, $data)
{
    global $config;

    // for debugging purposes track there the request originated
    $data['source'] = $url;

    cache_put($url, $data, CACHE_HTML, $config['IMDBage'], true);
}

/**
 * Extract source encoding from HTML code or HTTP header otherwise
 */
function get_response_encoding($response)
{
    $header = $encoding = null;

    // response array from cache
    if (is_array($response)) {
        if (isset($response['header']['Content-Type'])) {
            $header = $response['header']['Content-Type'];
        }
    }
    else {
        // Psr response
        $header = $response->getHeader('Content-Type');
    }

    if ($header) {
        $parsed = Psr7\Header::parse($header);
        if (array_key_exists('charset', $parsed[0]))
        {
            $encoding = strtolower($parsed[0]['charset']);
        }
    }

    if (!$encoding)
    {
        $encoding = 'iso-8859-1';
    }

    return $encoding;
}

/**
 * HTTP Client
 *
 * Returns the raw data from the given URL
 * decides whether to call Guzzle or playwright
 *
 * @param  string  $url      URL to fetch
 * @param  bool    $cache    use caching? defaults to false
 * @param  string  $post     POST data, if nonempty POST is used instead of GET
 * @param  integer $timeout  Timeout in seconds defaults to 15
 * @return mixed             HTTP response
 */
function httpClient($url, $cache = false, $para = null, $reload = false)
{
    if (forcePlaywright($url))
    {
        $response = httpClientPlaywright($url);
    }
    else
    {
        $response =  httpClientGuzzle($url, $cache, $para, $reload);
    }
    return $response;
}

function forcePlaywright($url)
{
    /*
    * November 2026:
    * Extensive testing showed all imdb.com HTML pages
    * return AWS WAF challenge pages to Guzzle (HTTP 202).
    *
    * Examples:
    *   /
    *   /title/*
    *   /name/*
    *   /fullcredits
    *   /plotsummary
    *   /faq
    *   /reviews
    *   /releaseinfo
    *   /mediaviewer
    *
    * Therefore all imdb.com traffic is routed directly
    * to Playwright.
    */
    $host = strtolower(parse_url($url, PHP_URL_HOST) ?? '');

    return in_array($host,
                    ['www.imdb.com',
                     'imdb.com'
                    ],
                    true
            );
}

/**
 * HTTP Client Playwright
 *
 * Returns the raw data from the given URL using playwright
 * @param  string  $url      URL to fetch
 * @return mixed             HTTP response
 */
function httpClientPlaywright($url)
{
    /**
    ** @todo
    ** look into whether to cache the playwright data
    */
    $pw = runPlaywright($url);

    if (!$pw['ok'])
    {
        return [
            'error'   => 'Playwright failed: ' . $pw['error'],
            'url'     => $url,
            'success' => false,
            'source'  => 'playwright-error'
        ];
    }

    return [
        'error'                => '',
        'url'                  => $url,
        'success'              => true,
        'encoding'             => 'UTF-8',
        'header'               => [],
        'data'                 => $pw['html'],
        'graphqlData'          => $pw['graphqlData'],
        'wafChallengeDetected' => $pw['wafDetected'],
        'source'               => 'playwright'
    ];
}

/**
 * HTTP Client Guzzle
 *
 * Returns the raw data from the given URL, uses proxy when configured
 * and follows redirects
 *
 * @author Andreas Goetz <cpuidle@gmx.de>
 * @param  string  $url      URL to fetch
 * @param  bool    $cache    use caching? defaults to false
 * @param  string  $post     POST data, if nonempty POST is used instead of GET
 * @param  integer $timeout  Timeout in seconds defaults to 15
 * @return mixed             HTTP response
 */
function httpClientGuzzle($url, $cache = false, $para = null, $reload = false)
{
    static $referer = 'https://www.imdb.com/search/';
    global $config;
    $client = new GuzzleHttp\Client();

    $requestConfig = [];
    $headers = '';  // additional HTTP headers, used for post data

    if (!empty($para) && array_key_exists('cookies', $para) && $para['cookies'])
    {
        $jar = new GuzzleHttp\Cookie\CookieJar();
        $requestConfig += ['cookies' => $jar];
    }

    $method  = 'GET';

    $post = isset($para['post']) ? $para['post'] : '';
    if ($post)
    {
        $method = 'POST';
        $requestConfig += ['headers' => ['Content-Type' => 'application/x-www-form-urlencoded']];
        $requestConfig += ['body' => $post];
    }

    // get data from cache?
    if ($cache &! $reload)
    {
        $resp = getHTTPcache($url.$post);
        if ($resp !== false)
        {
            $resp['cached'] = true;
            return $resp;
        }
    }

    // proxy setup
    if (!empty($config['proxy_host']) && !$para['no_proxy'])
    {
        $server = $config['proxy_host'];
        if (!($port = @$config['proxy_port']))
        {
            $port = 8080;
        }
        $requestConfig += ['proxy' => sprintf('tcp://%s:%d', $server, $port)];
    }

    // additional request headers
    if (!empty($para) && array_key_exists('header', $para) && $para['header'])
    {
        $requestConfig += ['headers' => $para['header']];
    }

    if (empty($requestConfig['headers']['Accept'])) $requestConfig['headers']['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
    if (empty($requestConfig['headers']['Accept-Language'])) $requestConfig['headers']['Accept-Language'] = ((isset($config['acclangbrowser']) && $config['acclangbrowser']) ? filter_input(INPUT_SERVER, 'HTTP_ACCEPT_LANGUAGE') : 'en-US;q=0.7,en;q=0.3');
    if (empty($requestConfig['headers']['DNT'])) $requestConfig['headers']['DNT'] = '1';
    if (empty($requestConfig['headers']['User-Agent'])) $requestConfig['headers']['User-Agent'] = filter_input(INPUT_SERVER, 'HTTP_USER_AGENT');
    if (empty($requestConfig['headers']['Referer'])) $requestConfig['headers']['Referer'] = $referer;
    
    $requestConfig['http_errors'] = false;

    #dlog(date("Y-m-d")." T".date("H-i-s")." - Guzzle: Before: url:".$url);
    $resp = $client->request($method, $url, $requestConfig);
    #dlog(date("Y-m-d")." T".date("H-i-s")." - Guzzle: After: url:".$url);

    $response['error'] = '';
    $response['url'] = $url;
    $response['success'] = false;
    $response['encoding'] = get_response_encoding($resp);
    $response['header'] = $resp->getHeaders();
    $response['data'] = (string) $resp->getBody();

    $status = $resp->getStatusCode();    
    // log response
    if ($config['httpclientlog'])
    {
        $log = fopen('httpClient.log', 'a');
        $logTime = date('Y-m-d H:i:s') . '.' . explode(' ', microtime())[1];
        fwrite($log, "****** {$logTime} - Guzzle: url: {$url} Status: {$status}");
        fwrite($log, headers_to_string($response['header']));
        fclose($log);
    }

    if ($config['debug'])
    {
        $logTime = date('Y-m-d H:i:s') . '.' . explode(' ', microtime())[1];
        dlog("******* {$logTime} - Guzzle: {$url} Status: {$status}");
    }
        
    // for checking which need to be forced to playwright that have been missed
    if ($config['debug'])
    {
        // Generate per-request log ID used in pwlog
        $logId = substr(md5(microtime(true) . rand()), 0, 8);
        $logTime = date('Y-m-d H:i:s') . '.' . explode(' ', microtime())[1];
        $contentType = $response['header']['Content-Type'][0] ?? 'unknown';
        $type = ($status == 202)
                    ? 'PLAYWRIGHT CANDIDATE'
                    : 'NOT PLAYWRIGHT CANDIDATE';

        $msg = "******* {$logTime} - " .
               "{$type}:" . 
               "{$url} " .
               "Guzzle Status:{$status} " .
               "ContentType:" . $contentType;
        pwlog($msg, $logId);
        
    }
    
    // verify status code
    switch ($status)
    {
        case 200:
            $response['success'] = true;
            $response['source'] = "guzzle";
            break;

        case 202:
            // AWS WAF challenge → Playwright fallback
            $response = httpClientPlaywright($url);
            $response['source'] = "PW-httpClientGuzzle";

            break;

        default:
            $response = [
                'error'   => 'Server returned wrong status: ' . $status .
                             ' Reason: ' . $resp->getReasonPhrase(),
                'url'     => $url,
                'success' => false,
                'source'  => 'guzzle-error'
            ];
            break;
    }
    
    // @todo i'm not sure on the side-effects of setting the previous requested URL as referer
    //        for the next, so disabled for now. might be something to investigate...
    //$referer = $url;

    // commit successful request to cache
    if ($cache && $response['success'])
    {
        putHTTPcache($url.$post, $response);
    }

    return $response;
}


/**
 * Print all header info using echo
 * @param response    Object homepage Psr7\Response
 */
function echoHeaders($headers)
{
    foreach ($headers as $name => $values) {
        echo $name . ': ' . implode(', ', $values) . "<br>";
    }
}

function headers_to_string($headers)
{
    $result = '';
    foreach ($headers as $name => $values) {
        $result .= $name . ': ' . implode(', ', $values) . "\n";
    }

    return $result;
}

/**
 * Downloads an URL to the given local file
 *
 * @param   string  $url    URL to download
 * @param   string  $local  Full path to save to
 * @return  bool            true on succes else false
 */
function download($url, $local)
{
    $resp = httpClient($url);

    if (!$resp['success'])
    {
        return false;
    }

    return(@file_put_contents($local, $resp['data']) !== false);
}

function detectEnvironment(): string
{
    // 1. Windows
    if (stripos(PHP_OS_FAMILY, 'Windows') !== false) 
    {
        return 'windows';
    }

    // 2. macOS
    if (PHP_OS_FAMILY === 'Darwin') 
    {
        return 'mac';
    }

    // 3. Linux
    if (PHP_OS_FAMILY === 'Linux') 
    {
        // Detect NAS (Synology, QNAP, TrueNAS)
        $isNas = file_exists('/etc.defaults/VERSION')       // Synology
              || file_exists('/etc/config/uLinux.conf')    // QNAP
              || file_exists('/etc/truenas-version');      // TrueNAS SCALE

        if ($isNas) 
        {
            $arch = php_uname('m');
            if (stripos($arch, 'aarch64') !== false) return 'linux-nas-arm64';
            if (stripos($arch, 'x86_64') !== false) return 'linux-nas-intel';
            return 'linux-nas-unknown';
        }

        // Detect webserver user (PHP reports file owner, not Apache worker)
        $user = get_current_user();

        // Detect actual Apache worker user (System Apache or XAMPP)
        $apacheUser = trim(shell_exec("ps -eo user,args | awk '/apache2|httpd/ && !/grep/ && \$1!=\"root\" {print \$1; exit}'"));

        // XAMPP detection:
        // Must be installed AND running (daemon)
        if (file_exists('/opt/lampp') && $apacheUser === 'daemon') 
        {
            return 'linux-apache-lampp';
        }

        // Debian/Ubuntu/Mint system Apache
        if ($user === 'www-data' || $apacheUser === 'www-data') 
        {
            return 'linux-apache-system';
        }

        // RedHat/CentOS/Fedora
        if ($user === 'apache' || $apacheUser === 'apache') 
        {
            return 'linux-apache-redhat';
        }

        // Arch/Manjaro
        if ($user === 'http' || $apacheUser === 'http') 
        {
            return 'linux-apache-arch';
        }

        // Fallback
        return 'linux-unknown';
    }

    return 'unknown';
}

function runPlaywright(string $url): array
{
    global $config;

    // Generate per-request log ID used in pwlog
    $logId = substr(md5(microtime(true) . rand()), 0, 8);

    // ENVIRONMENT DETECTION FIRST
    $env = detectEnvironment();

    // Acquire lock only for non-NAS
    $lock = null;
    $isNas = in_array($env, ['linux-nas-arm64', 'linux-nas-intel'], true);

    if (!$isNas) {
        $lock = playwrightLock_acquire($env, $url);
        if ($lock === false) {
            $pwlog("timeout: $url", $logId);
            return [
                'ok'    => false,
                'error' => 'Playwright-timeout: ' . $url,
                'cmd'   => null
            ];
        }
    }

    // *** ALL LOGGING NOW INSIDE LOCK WINDOW ***
    pwlog("**************", $logId);
    $logTime = date('Y-m-d H:i:s') . '.' . explode(' ', microtime())[1];
    pwlog("$logTime - Start runPlaywright: $url", $logId);
    pwlog("detectedEnvironment: $env", $logId);

    // COMMAND BUILDING
    $path = './lib/playwright';
    $cmd  = null;

    switch ($env) {

        case 'windows':
            $node   = escapeshellarg("$path/win/node/node.exe");
            $script = escapeshellarg("$path/win/imdb-fetch-win-headless.mjs");
            $cmd = "cmd /C set \"PLAYWRIGHT_BROWSERS_PATH=$path/win/pw/node_modules/playwright-core/.local-browsers\" && $node $script " . escapeshellarg($url);
            break;

        // macOS (placeholder) - linux install may work
        case 'mac':
        case 'mac-arm':
        case 'mac-intel':
            break;

        // LINUX (new architecture: wrapper + sudo → apache user)
        case 'linux-apache-system':
        case 'linux-apache-lampp':
            $playroot = "$path/linux";
            $wrapper  = realpath("$playroot/imdb-fetch-linux-headless.sh");
            $runUser  = get_current_user();
            $cmd = "/usr/bin/sudo -n -u $runUser $wrapper " . escapeshellarg($url);
            break;

        case 'linux-nas-arm64':
        case 'linux-nas-intel':
            $script = escapeshellarg("$path/linux-nas-arm64/imdb-fetch-linux-nas-headless.js");
            $cmd = "node $script " . escapeshellarg($url);
            break;

        default:
            if ($lock) playwrightLock_release($lock);
            return [
                'ok'    => false,
                'error' => 'Unsupported environment: ' . $env,
                'cmd'   => null
            ];
    }

    pwlog("cmd: $cmd", $logId);

    // EXECUTE (inside lock)
    $output = shell_exec($cmd . " 2>&1");

    // RELEASE LOCK IMMEDIATELY AFTER PLAYWRIGHT FINISHES
    if ($lock) {
        playwrightLock_release($env, $lock);
    }

    // NO OUTPUT
    if (!$output) {
        pwlog("No output from Playwright", $logId);
        return [
            'ok'    => false,
            'error' => 'No output from Playwright',
            'cmd'   => $cmd
        ];
    }

    /// Split into lines
    $lines = explode("\n", (string)$output);

    // Remove trailing empty lines only
    while (count($lines) > 1 && trim(end($lines)) === '') {
        array_pop($lines);
    }

    // Last non-empty line is JSON
    $jsonLine = trim(end($lines));

    // LOG WRAPPER OUTPUT (outside lock)
    pwlog("Start Playwright Output", $logId);

    // Print all lines except the last one
    for ($i = 0; $i < count($lines) - 1; $i++) {
        pwlog(trim($lines[$i]), $logId);
    }

    // Truncate JSON for preview
    $max = 500;
    $jsonPreview = strlen($jsonLine) > $max
        ? substr($jsonLine, 0, $max) . "... [truncated]"
        : $jsonLine;

    pwlog("JSON: $jsonPreview", $logId);
    pwlog("End Playwright Output", $logId);

    // Decode JSON
    $json = json_decode($jsonLine, true);

    if (!is_array($json)) {
        pwlog("Invalid JSON", $logId);
        return [
            'ok'    => false,
            'error' => 'Invalid JSON from Playwright',
            'raw'   => $output,
            'cmd'   => $cmd
        ];
    }

    return $json;
}

function playwrightLock_acquire($env, $url)
{
    global $config;

    // NAS mode → skip locking entirely
    if (in_array($env, ['linux-nas-arm64', 'linux-nas-intel'], true)) {
        return true;
    }

    $maxAgeSeconds = 300;
    $maxWait       = 240;

    $lockFile = "./cache/locks/imdb_playwright_fetch.lock";
    $dir = dirname($lockFile);

    if (!is_dir($dir)) {
        @mkdir($dir, 0777, true);
    }

    $lock = fopen($lockFile, "c+");
    if (!$lock) {
        pwlog("playwrightLock_acquire: cannot open lock file: $url", $logId);
        return false;
    }

    $waited = 0;

    while (!flock($lock, LOCK_EX | LOCK_NB)) {

        clearstatcache(true, $lockFile);
        $mtime = @filemtime($lockFile) ?: time();

        if (time() - $mtime > $maxAgeSeconds) {
            flock($lock, LOCK_EX);
            ftruncate($lock, 0);
            fwrite($lock, (string)time());
            fflush($lock);
            pwlog("playwrightLock_acquire: stale lock reset after $waited sec: $url", $logId);
            return $lock;
        }

        sleep(1);
        $waited++;

        if ($waited >= $maxWait) {
            fclose($lock);
            pwlog("playwrightLock_acquire: timeout after $waited sec: $url", $logId);
            return false;
        }
    }

    ftruncate($lock, 0);
    fwrite($lock, (string)time());
    fflush($lock);

    if ($waited > 0) {
        pwlog("playwrightLock_acquire: waited $waited sec: $url", $logId);
    }

    return $lock;
}

function playwrightLock_release($env, $lock)
{
    global $config;

    // NAS mode → no lock to release
    if (in_array($env, ['linux-nas-arm64', 'linux-nas-intel'], true)) {
        return;
    }

    if ($lock) {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function pwlog($msg, $logId) 
{
    // Local logging wrapper (does NOT modify global dlog)
    global $config;
    
    if ($config['debug'])
    {
        dlog_pw("[PW:$logId] $msg");
    }
}

?>
