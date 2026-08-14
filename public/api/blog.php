<?php
/**
 * blog.php — server-side rendering of a blog page for search crawlers.
 *
 * Why this exists rather than reusing the ogProxy redirect: the crawler rule in
 * ../.htaccess sends social bots to the Cloud Function with `R=302`, and a
 * redirect is exactly right for them — they read the og: tags off whatever they
 * land on and never care which host served it.
 *
 * A SEARCH crawler cares a great deal. A 302 to
 * us-central1-….cloudfunctions.net tells Google the content lives on that host,
 * so the article would be indexed (if at all) under a URL nobody can share and
 * that carries none of mindgigs.com's authority. The page has to be served at
 * its own address, with a 200.
 *
 * So this fetches the same Cloud Function server-side and echoes the result.
 * Apache rewrites INTERNALLY to this file (no `R` flag), so from the crawler's
 * side the response simply is www.mindgigs.com/{handle}/blog/{slug}, status 200.
 * That is Google's documented "dynamic rendering" pattern, and it stays honest
 * because the HTML it returns is built by the same renderPostBlocks() the
 * browser page uses — a crawler and a reader cannot be shown different words.
 *
 * Not an open relay: `path` must match one of the two blog URL shapes, and the
 * function is fixed below. Anything else 404s rather than being forwarded.
 *
 * Apache serves this directly — the SPA catch-all is guarded by
 * `RewriteCond %{REQUEST_FILENAME} !-f`, and this is a real file.
 */

const FUNCTIONS_BASE = 'https://us-central1-mindgigs-62f27.cloudfunctions.net';
const TIMEOUT_SECONDS = 8;

$path = isset($_GET['path']) ? $_GET['path'] : '';

// {handle}/blog  or  {handle}/blog/{post-slug}. Deliberately strict: this is
// the only thing that stops the parameter being used to fetch arbitrary paths.
if (!preg_match('#^[a-z0-9][a-z0-9_-]{0,38}/blog(/[a-z0-9][a-z0-9-]{0,119})?$#', $path)) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Not found';
    exit;
}

$url = FUNCTIONS_BASE . '/ogProxy?path=' . rawurlencode($path);

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT        => TIMEOUT_SECONDS,
    CURLOPT_FOLLOWLOCATION => false,
    // Identifies these calls in the function's logs, and keeps them apart from
    // a crawler hitting ogProxy directly.
    CURLOPT_USERAGENT      => 'mindgigs-blog-ssr/1.0',
]);
$body   = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

// The function was unreachable or unhappy. Fall through to the SPA rather than
// serving an error page: a crawler that renders JavaScript still gets the
// article, and one that doesn't sees nothing worse than an empty shell. A 5xx
// here would instead tell Google the URL itself is broken.
if ($body === false || $status !== 200) {
    $index = dirname(__DIR__) . '/index.html';
    header('Content-Type: text/html; charset=utf-8');
    // 200, not the failed status — this IS the page, just without the
    // pre-rendering. Telling a crawler otherwise would deindex a healthy URL.
    http_response_code(200);
    if (is_readable($index)) {
        readfile($index);
    } else {
        echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"></head><body></body></html>';
    }
    exit;
}

header('Content-Type: text/html; charset=utf-8');
// Matches the function's own cache window. Posts change rarely, and a crawler
// re-fetching every few minutes gains nothing.
header('Cache-Control: public, max-age=300');
http_response_code(200);
echo $body;
