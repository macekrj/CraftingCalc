/* ------------------------------------------------------------------
   Tiny Express wrapper for the crafting calculator.
   Features:
   • Global ON/OFF switch (runtime toggle via /admin/toggle)
   • OPTIONAL protection:
        – Basic‑Auth (username/password)   OR
        – One‑time token URL
        – (no protection if you comment both sections)
   • Serves the static files in ./public
   • Prints the local URL on startup (e.g. http://192.168.1.45:3000)
   • Works behind ngrok/localtunnel when you need external access.
   ------------------------------------------------------------------ */

require('dotenv').config();               // load .env → process.env

const express = require('express');
const basicAuth = require('basic-auth');
const crypto = require('crypto');
const os = require('os');
const path = require('path');

const app = express();
const port = Number(process.env.PORT) || 3000;

/* -----------------------------------------------------------------
   GLOBAL STATE
   ----------------------------------------------------------------- */
let APP_ON = (process.env.APP_ON || 'true').toLowerCase() === 'true';
let ONE_TIME_TOKEN = null;   // generated each time the app is turned ON (if token mode active)

/* -----------------------------------------------------------------
   HELPERS
   ----------------------------------------------------------------- */
function getLocalIPv4() {
    const ifaces = os.networkInterfaces();
    for (const name of Object.keys(ifaces)) {
        for (const iface of ifaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}

/* -----------------------------------------------------------------
   MIDDLEWARE – ON/OFF switch
   ----------------------------------------------------------------- */
function onOffMiddleware(req, res, next) {
    if (APP_ON) return next();

    // App is OFF → serve a simple Service‑Unavailable page
    if (req.path.startsWith('/admin')) return next(); // allow admin toggle
    res.status(503).send(`
        <h1>Service Unavailable</h1>
        <p>The calculator is currently offline. Please try again later.</p>
    `);
}

/* -----------------------------------------------------------------
   MIDDLEWARE – OPTIONAL PROTECTION (Basic‑Auth OR one‑time token)
   ----------------------------------------------------------------- */
let protectMiddleware = (req, res, next) => next(); // default – no protection

// ---- BASIC‑AUTH ---------------------------------------------------
if (process.env.BASIC_AUTH_USER && process.env.BASIC_AUTH_PASS) {
    console.log('🔐 Using HTTP Basic‑Auth protection');
    protectMiddleware = (req, res, next) => {
        const credentials = basicAuth(req);
        if (!credentials ||
            credentials.name !== process.env.BASIC_AUTH_USER ||
            credentials.pass !== process.env.BASIC_AUTH_PASS) {
            res.set('WWW-Authenticate', 'Basic realm="Crafting‑Calculator"');
            return res.status(401).send('Access denied');
        }
        next();
    };
}

// ---- ONE‑TIME TOKEN -----------------------------------------------
if (process.env.TOKEN_SECRET !== undefined) {
    console.log('🔐 Using one‑time token protection (generated at runtime)');
    protectMiddleware = (req, res, next) => {
        // token appears in the URL: /token/:secret/…
        const tokenFromUrl = req.params.secret;
        if (ONE_TIME_TOKEN && tokenFromUrl === ONE_TIME_TOKEN) {
            // token matches → allow request to continue
            return next();
        }
        // otherwise block
        res.status(403).send('Forbidden – invalid token');
    };
}

/* -----------------------------------------------------------------
   ADMIN ROUTES – toggle ON/OFF, show token, etc.
   ----------------------------------------------------------------- */
// GET /admin/toggle  → flips the global flag
app.get('/admin/toggle', (req, res) => {
    APP_ON = !APP_ON;
    if (APP_ON) {
        // generate a fresh one‑time token (if we are using that mode)
        if (process.env.TOKEN_SECRET !== undefined) {
            ONE_TIME_TOKEN = crypto.randomBytes(12).toString('hex');
            console.log('\n🔑 ONE‑TIME TOKEN GENERATED →');
            console.log(`   http://${getLocalIPv4()}:${port}/token/${ONE_TIME_TOKEN}/`);
        }
    } else {
        ONE_TIME_TOKEN = null; // discard token when we go OFF
    }
    console.log(`\n⚙️  APP is now ${APP_ON ? 'ON' : 'OFF'}`);
    res.send(`APP is now ${APP_ON ? 'ON' : 'OFF'}`);
});

/* -----------------------------------------------------------------
   GLOBAL middleware stack
   ----------------------------------------------------------------- */
app.use(onOffMiddleware);    // returns 503 if the app is OFF
app.use(protectMiddleware);  // optional auth / token

/* -----------------------------------------------------------------
   STATIC FILES
   ----------------------------------------------------------------- */
app.use(express.static(path.join(__dirname, 'public')));

/* -----------------------------------------------------------------
   ONE‑TIME‑TOKEN ROUTE (if enabled)
   ----------------------------------------------------------------- */
if (process.env.TOKEN_SECRET !== undefined) {
    // Any request that starts with /token/:secret gets the token stripped
    // and then falls through to the static middleware above.
    app.use('/token/:secret', (req, res, next) => {
        // token already validated in protectMiddleware, just strip it out
        req.url = req.url.replace(/^\/[^/]+/, '');
        next();
    }, express.static(path.join(__dirname, 'public')));
}

/* -----------------------------------------------------------------
   FALLBACK 404
   ----------------------------------------------------------------- */
app.use((req, res) => {
    res.status(404).send(`
        <h1>404 – Not found</h1>
        <p>The requested resource does not exist.</p>
    `);
});

/* -----------------------------------------------------------------
   START SERVER
   ----------------------------------------------------------------- */
app.listen(port, () => {
    const localIP = getLocalIPv4();
    console.log('\n🚀  Crafting‑Calculator server started');
    console.log(`   👉  Local URL: http://${localIP}:${port}/`);
    console.log(`   👉  Admin toggle: http://${localIP}:${port}/admin/toggle`);
    console.log(`   👉  Current state: ${APP_ON ? 'ON' : 'OFF'}`);

    // If we start already ON and token mode is active, create the token now
    if (APP_ON && process.env.TOKEN_SECRET !== undefined) {
        ONE_TIME_TOKEN = crypto.randomBytes(12).toString('hex');
        console.log('\n🔑 ONE‑TIME TOKEN (valid while ON) →');
        console.log(`   http://${localIP}:${port}/token/${ONE_TIME_TOKEN}/`);
    }
});
