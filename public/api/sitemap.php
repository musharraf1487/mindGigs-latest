<?php
/**
 * sitemap.php — /sitemap.xml, generated from live data.
 *
 * ../.htaccess rewrites /sitemap.xml here internally, so Google still fetches
 * the same address with a 200. The list comes from the `sitemap` Cloud
 * Function (src/ssr/prerender.js → renderSitemap), which reads the expert
 * roster and published posts directly. The old file was written by hand-running
 * scripts/generateSitemap.js and drifted every time an expert joined between
 * runs — a new profile could sit outside the sitemap for weeks.
 *
 * Cached on disk for an hour. If the function is unreachable, the last good
 * copy is served; with no good copy at all, the static ../sitemap.xml that
 * ships with the build is the fallback.
 */

const SITEMAP_URL   = 'https://us-central1-mindgigs-62f27.cloudfunctions.net/sitemap';
const FRESH_SECONDS = 3600;

$dir = sys_get_temp_dir() . '/mindgigs-ssr';
if (!is_dir($dir)) @mkdir($dir, 0700, true);
$file = $dir . '/sitemap.xml';

$xml = null;
if (is_readable($file) && time() - (int) @filemtime($file) < FRESH_SECONDS) {
    $xml = @file_get_contents($file);
}

if (!$xml && function_exists('curl_init')) {
    $ch = curl_init(SITEMAP_URL);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 8,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_USERAGENT      => 'mindgigs-sitemap/1.0',
    ]);
    $body   = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    // A real urlset, not an error page that happened to come back 200.
    if ($body !== false && $status === 200 && strpos($body, '<urlset') !== false) {
        $xml = $body;
        $tmp = $file . '.' . getmypid() . '.tmp';
        if (@file_put_contents($tmp, $xml) !== false) @rename($tmp, $file);
    }
}

// Stale copy, then the static file from the build.
if (!$xml && is_readable($file)) $xml = @file_get_contents($file);
if (!$xml) $xml = @file_get_contents(dirname(__DIR__) . '/sitemap.xml');

if (!$xml) {
    http_response_code(503);
    header('Retry-After: 3600');
    exit;
}

header('Content-Type: application/xml; charset=utf-8');
header('Cache-Control: public, max-age=3600');
echo $xml;
