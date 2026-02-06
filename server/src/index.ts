import express from 'express';
import compression from 'compression';
import cors from 'cors';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import 'reflect-metadata';
import { initializeDatabase, AppDataSource } from './db';
import routes from './routes';
import { Link } from './entities/Link';

dotenv.config();

const app = express();
app.use(compression());
const port = process.env.PORT || 8080;

// Security & SEO Headers
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
});

// Rate limiting (exclude import endpoint from strict limits)
const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: process.env.NODE_ENV === 'production' ? 100 : 1000,
    message: { error: 'Too many requests from this IP, please try again later.', code: 'RATE_LIMIT_EXCEEDED' },
    standardHeaders: true,
    legacyHeaders: false,
});

const importLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // Allow 10 imports per 15 minutes
    message: { error: 'Too many import requests. Please try again later.', code: 'RATE_LIMIT_EXCEEDED' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Apply rate limiting to API routes (import has separate limit)
app.use('/api', (req, res, next) => {
    if (req.path === '/links/import') {
        return importLimiter(req, res, next);
    }
    return generalLimiter(req, res, next);
});

// CORS configuration - allow specific origins or default to wildcard for dev
const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',').map(o => o.trim()) || ['*'];
app.use(cors({
    origin: allowedOrigins.includes('*') ? '*' : (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    }
}));
app.use(express.json({ limit: '10mb' })); // Increase limit for import files
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/health', async (req, res) => {
    try {
        // Check database connectivity
        await AppDataSource.query('SELECT 1');
        res.json({ status: 'healthy', database: 'connected' });
    } catch (error) {
        res.status(503).json({ status: 'unhealthy', database: 'disconnected' });
    }
});

// SEO Endpoints
app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    const protocol = req.secure ? 'https' : 'http';
    res.send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${protocol}://${req.headers.host}/sitemap.xml`);
});

app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml');
    const protocol = req.secure ? 'https' : 'http';
    const domain = `${protocol}://${req.headers.host}`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${domain}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
    res.send(xml);
});

// API Routes
app.use('/api', routes);

// Proxy Middleware
import { createProxyMiddleware } from 'http-proxy-middleware';

const clientProxy = createProxyMiddleware({
    target: `http://client:5173`,
    changeOrigin: true,
    ws: true, // support websockets for HMR
});

// Proxy assets and specific vite paths first
// Proxy assets and specific vite paths - robust handler that preserves paths
app.use((req, res, next) => {
    const path = req.path;
    // Check if it's a specific Vite asset path or has a file extension
    if (
        path.startsWith('/@') ||
        path.startsWith('/node_modules') ||
        path.startsWith('/src') ||
        path.startsWith('/assets') ||
        path.includes('.')
    ) {
        return clientProxy(req, res, next);
    }
    next();
});

// Redirect Logic - catch all non-API, non-asset paths
app.use(async (req: any, res: any, next: any) => {
    // Skip if this is an API route (already handled above)
    if (req.path.startsWith('/api')) {
        return next();
    }

    // Skip root path - let it go to client proxy
    if (req.path === '/' || req.path === '') {
        return next();
    }

    // Use req.path to reliably capture the full path including slashes
    // req.path will be like "/filer/physical" for go/filer/physical
    // Strip leading slash to get the keyword
    const keyword = req.path.startsWith('/') ? req.path.slice(1) : req.path;
    
    // Log request details for debugging
    console.log(`[Redirect] ${req.method} ${req.path} - Host: ${req.headers.host} - Keyword: ${keyword}`);

    // Ignore empty keywords (shouldn't happen after root check, but safety check)
    if (!keyword || keyword.length === 0) {
        return next();
    }

    // Ignore common assets and files with extensions that might fall through
    if (keyword === 'favicon.ico' || keyword.includes('.')) {
        return next();
    }

    try {
        const linkRepository = AppDataSource.getRepository(Link);
        const link = await linkRepository.findOneBy({ keyword });

        if (link) {
            // Atomic hit increment (don't block redirect)
            linkRepository.increment({ keyword }, 'hits', 1).catch(err => {
                console.error('Error incrementing hit counter:', err);
            });

            // Use 301 (permanent redirect) for better browser compatibility
            // Set explicit headers to ensure proper redirect handling
            console.log(`[Redirect] ${keyword} -> ${link.url} (301)`);
            
            // Ensure response is properly formatted
            res.writeHead(301, {
                'Location': link.url,
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                'Pragma': 'no-cache',
                'Expires': '0'
            });
            res.end();
            return;
        } else {
            // Not found in DB, redirect to dashboard with search query
            const clientUrl = process.env.CLIENT_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');
            const redirectUrl = clientUrl ? `${clientUrl}/?q=${encodeURIComponent(keyword)}` : `/?q=${encodeURIComponent(keyword)}`;
            return res.redirect(redirectUrl);
        }
    } catch (e) {
        console.error('Error in redirect handler:', e);
        // On error, try next middleware (proxy to client)
        next();
    }
});

app.use('*', clientProxy);

// Global error handler (must be last)
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Unhandled error in Express:', err);
    console.error('Error stack:', err.stack);
    if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR', message: process.env.NODE_ENV === 'development' ? err.message : undefined });
    }
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error: Error) => {
    console.error('Uncaught Exception:', error);
    process.exit(1);
});



// Start Server
import https from 'https';
import fs from 'fs';
import http from 'http';

initializeDatabase().then(() => {
    // Check for certificates
    const certPath = '/app/certs/fullchain.crt';
    const keyPath = `/app/certs/${process.env.CERT_KEY_FILENAME || '_star_.eng.cohesity.com.key'}`;

    if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
        const options = {
            key: fs.readFileSync(keyPath),
            cert: fs.readFileSync(certPath),
        };

        // HTTPS Server
        https.createServer(options, app).listen(443, () => {
            console.log(`Secure Server is running at https://localhost:443`);
        });

        // HTTP Redirect Server (Optional 80 -> 443)
        // If port 80 is also mapped, we can redirect. 
        // Or we can just run HTTP on 8080 as before if needed, but standard is redirect.
        http.createServer((req, res) => {
            res.writeHead(301, { "Location": "https://" + req.headers['host'] + req.url });
            res.end();
        }).listen(80, () => {
            console.log(`HTTP Redirect Server running at http://localhost:80`);
        });

    } else {
        console.warn("Certificates not found. Falling back to HTTP.");
        // Listen on port 80 to match docker-compose port mapping
        app.listen(80, () => {
            console.log(`Server is running at http://localhost:80`);
        });
    }
});
