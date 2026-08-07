<?php
/**
 * mg.php — same-origin relay to the mindGigs Cloud Functions.
 *
 * Why this exists: the app is served from SiteGround while the API lives on
 * *.cloudfunctions.net, so every backend call is cross-origin to a third-party
 * domain. Ad blockers, VPNs, antivirus web-shields and some ISP filters block
 * that domain wholesale, and when they do the browser kills the request before
 * it reaches the network — surfacing as a bare "Failed to fetch" with a
 * perfectly healthy server on the other end. Nothing server-side can fix that,
 * because the request never arrives.
 *
 * Relaying through the site's own origin removes the third-party domain from
 * the picture entirely: to the browser it's a request to www.mindgigs.com,
 * indistinguishable from loading a page. It also sidesteps CORS, since a
 * same-origin request has none.
 *
 * The client tries the direct Cloud Function first and only falls back here
 * when the browser blocks it — see changeEmail() in src/services/authService.js.
 * So on a normal connection this file is never touched.
 *
 * Not an open relay: it forwards only to the fixed project below, only to the
 * explicitly named functions, and only POST. The functions do their own
 * authentication — this just carries the Authorization header through, and
 * cannot grant access to anything a direct call wouldn't.
 *
 * Apache serves this directly: the SPA catch-all in .htaccess is guarded by
 * `RewriteCond %{REQUEST_FILENAME} !-f`, and this is a real file.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

const FUNCTIONS_BASE = 'https://us-central1-mindgigs-62f27.cloudfunctions.net';

// Only these. Adding a function here is a deliberate act, not a default.
$ALLOWED = ['changeUserEmail'];

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

$fn = isset($_GET['fn']) ? $_GET['fn'] : '';
if (!in_array($fn, $ALLOWED, true)) {
    http_response_code(404);
    echo json_encode(['error' => 'Unknown endpoint']);
    exit;
}

$body = file_get_contents('php://input');
if ($body === false) $body = '';

// The caller's Firebase ID token. getallheaders() isn't available on every
// SAPI, so fall back to the CGI variables — including HTTP_AUTHORIZATION,
// which some Apache setups strip into REDIRECT_HTTP_AUTHORIZATION.
$authHeader = '';
if (function_exists('getallheaders')) {
    foreach (getallheaders() as $name => $value) {
        if (strcasecmp($name, 'Authorization') === 0) { $authHeader = $value; break; }
    }
}
if ($authHeader === '' && isset($_SERVER['HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
}
if ($authHeader === '' && isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
}

$headers = ['Content-Type: application/json'];
if ($authHeader !== '') $headers[] = 'Authorization: ' . $authHeader;

$url = FUNCTIONS_BASE . '/' . $fn;

if (function_exists('curl_init')) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => $body,
        CURLOPT_HTTPHEADER     => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 60,
        CURLOPT_CONNECTTIMEOUT => 15,
    ]);
    $response = curl_exec($ch);
    $status   = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr  = curl_error($ch);
    curl_close($ch);

    if ($response === false || $status === 0) {
        // The relay itself couldn't reach the API. Say so plainly rather than
        // echoing a 200 with an empty body, which the client would misread as
        // a successful change.
        http_response_code(502);
        echo json_encode(['error' => 'Could not reach the mindGigs API. Please try again.']);
        error_log('[mg.php] upstream failure for ' . $fn . ': ' . $curlErr);
        exit;
    }

    http_response_code($status);
    echo $response;
    exit;
}

// No cURL — allow_url_fopen fallback. ignore_errors keeps the body of 4xx/5xx
// responses, which carry the user-facing error message.
$context = stream_context_create([
    'http' => [
        'method'        => 'POST',
        'header'        => implode("\r\n", $headers),
        'content'       => $body,
        'timeout'       => 60,
        'ignore_errors' => true,
    ],
]);
$response = @file_get_contents($url, false, $context);
if ($response === false) {
    http_response_code(502);
    echo json_encode(['error' => 'Could not reach the mindGigs API. Please try again.']);
    exit;
}

$status = 200;
if (isset($http_response_header[0]) && preg_match('#HTTP/\S+\s+(\d{3})#', $http_response_header[0], $m)) {
    $status = (int) $m[1];
}
http_response_code($status);
echo $response;
