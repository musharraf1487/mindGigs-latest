<?php
/**
 * page.php — serves every page of the SPA with its content already in the HTML.
 *
 * The SPA catch-all at the bottom of ../.htaccess used to hand every URL the
 * same index.html: an empty <div id="root"> and a canonical pointing at the
 * homepage. Google had to queue each URL for a JavaScript render before it
 * could see anything, and deferred 100+ of them indefinitely ("Discovered –
 * currently not indexed"). The catch-all now lands here instead.
 *
 * For each request this:
 *   1. asks the `prerender` Cloud Function for the page's <head> tags and a
 *      semantic <body> fragment (see src/ssr/prerender.js),
 *   2. splices them into the built index.html — head between the ssr-head
 *      markers, body inside #root — and
 *   3. serves the result with the function's status (404 for a handle nobody
 *      holds, 200 otherwise).
 * React then mounts over #root exactly as before.
 *
 * EVERY visitor gets this, browser or crawler. No User-Agent is looked at, so
 * there is nothing here Google could call cloaking.
 *
 * ── Caching ──────────────────────────────────────────────────────────────────
 * The finished fragments are cached on disk for FRESH_SECONDS. Past that the
 * stale copy is served at once and refreshed after the response has been sent
 * (fastcgi_finish_request), so a visitor or crawler only ever waits on the
 * function when a page has never been rendered. Response time matters twice
 * over here: it's a Core Web Vital, and Google slows its crawl rate for sites
 * that answer slowly.
 *
 * ── Failure ──────────────────────────────────────────────────────────────────
 * If the function is slow or down and there's no cached copy, the plain shell
 * is served — the site behaves exactly as it did before this file existed,
 * minus the homepage canonical, which is stripped because on any other URL it
 * is actively wrong. Never an error status: telling Google a healthy URL is
 * broken would de-index it.
 */

const PRERENDER_URL  = 'https://us-central1-mindgigs-62f27.cloudfunctions.net/prerender';
const FRESH_SECONDS  = 300;            // serve without refreshing
const STALE_SECONDS  = 7 * 86400;      // serve stale while refreshing, up to this
const TIMEOUT        = 4;              // seconds; past this the shell goes out
const HEAD_START     = '<!-- ssr-head -->';
const HEAD_END       = '<!-- /ssr-head -->';
const ROOT_EMPTY     = '<div id="root"></div>';

$shellPath = dirname(__DIR__) . '/index.html';
$shell = is_readable($shellPath) ? file_get_contents($shellPath) : false;
if ($shell === false) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Site is being updated. Please refresh in a minute.';
    exit;
}

// The original URL — Apache's internal rewrite leaves REQUEST_URI untouched.
$path = parse_url(isset($_SERVER['REQUEST_URI']) ? $_SERVER['REQUEST_URI'] : '/', PHP_URL_PATH);
$path = is_string($path) ? trim($path, '/') : '';

// Only shapes the app can route: handle, book and post slugs, category slugs.
// Anything else (dotfiles, stray .php probes, over-long junk) gets the shell
// without a function call, so the cache can't be filled with garbage keys.
$renderable = strlen($path) <= 200
    && preg_match('#^[A-Za-z0-9_\-/%.]*$#', $path)
    && strpos($path, '..') === false
    && in_array($_SERVER['REQUEST_METHOD'], ['GET', 'HEAD'], true);

$page = $renderable ? cached_page(strtolower($path)) : null;

header('Content-Type: text/html; charset=utf-8');
// Same policy the static index.html had: always revalidate, because the shell
// names this build's hashed asset files and a cached copy would outlive them.
header('Cache-Control: no-cache, must-revalidate');

if ($page === null) {
    http_response_code(200);
    echo shell_without_page_canonical($shell, $path);
    exit;
}

http_response_code((int) $page['status'] === 404 ? 404 : 200);
echo assemble($shell, $page);
exit;

// ─────────────────────────────────────────────────────────────────────────────

/** index.html with the page's head and body in place. */
function assemble($shell, $page) {
    $start = strpos($shell, HEAD_START);
    $end   = strpos($shell, HEAD_END);
    if ($start !== false && $end !== false && $end > $start) {
        $shell = substr($shell, 0, $start + strlen(HEAD_START))
            . "\n  " . $page['head'] . "\n  "
            . substr($shell, $end);
    }
    if ($page['body'] !== '') {
        $pos = strpos($shell, ROOT_EMPTY);
        if ($pos !== false) {
            $shell = substr($shell, 0, $pos)
                . '<div id="root">' . $page['body'] . '</div>'
                . substr($shell, $pos + strlen(ROOT_EMPTY));
        }
    }
    return $shell;
}

/**
 * The fallback shell. Its static canonical names the homepage, which is right
 * for "/" and wrong everywhere else — left in, every URL served this way would
 * tell Google it's a duplicate of the homepage.
 */
function shell_without_page_canonical($shell, $path) {
    if ($path === '') return $shell;
    return preg_replace('#\s*<link rel="canonical"[^>]*>#', '', $shell, 1);
}

function cache_file($path) {
    $dir = sys_get_temp_dir() . '/mindgigs-ssr';
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    return $dir . '/' . sha1($path) . '.json';
}

/**
 * The page's fragments: fresh from cache, stale from cache (refreshed after
 * the response), or fetched now. Null when there's nothing usable.
 */
function cached_page($path) {
    $file = cache_file($path);
    $cached = null;
    if (is_readable($file)) {
        $cached = json_decode((string) @file_get_contents($file), true);
        if (!is_array($cached) || !isset($cached['at'], $cached['head'], $cached['body'])) $cached = null;
    }

    if ($cached !== null) {
        // File time, not the stored `at`: the touch() below pushes it forward,
        // which is what stops a burst of requests all refreshing at once.
        $age = time() - (int) @filemtime($file);
        if ($age < FRESH_SECONDS) return $cached;
        if ($age < STALE_SECONDS) {
            // Serve now, refresh once the visitor has their page. Touched
            // first, so a burst of requests doesn't all refresh at once — if
            // the refresh fails, the old copy simply stays for another round.
            @touch($file);
            register_shutdown_function(function () use ($path, $file) {
                if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
                fetch_and_store($path, $file);
            });
            return $cached;
        }
    }

    return fetch_and_store($path, $file);
}

function fetch_and_store($path, $file) {
    if (!function_exists('curl_init')) return null;
    $ch = curl_init(PRERENDER_URL . '?path=' . rawurlencode($path));
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => TIMEOUT,
        CURLOPT_CONNECTTIMEOUT => 2,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_USERAGENT      => 'mindgigs-page/1.0',
    ]);
    $raw    = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($raw === false || $status !== 200) return null;
    $page = json_decode($raw, true);
    if (!is_array($page) || !isset($page['status'], $page['head'], $page['body'])
        || !is_string($page['head']) || !is_string($page['body'])) {
        return null;
    }
    $page['at'] = time();

    // Only real pages are cached. A 404 is cheap to recompute and caching it
    // would let anyone fill the disk by requesting made-up handles.
    if ((int) $page['status'] === 200) {
        $tmp = $file . '.' . getmypid() . '.tmp';
        if (@file_put_contents($tmp, json_encode($page)) !== false) @rename($tmp, $file);
    }
    return $page;
}
