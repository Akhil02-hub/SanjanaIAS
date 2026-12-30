import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

// app.js is a dual-mode IIFE (browser + CommonJS). Load it in Node so the
// bot-facing page uses the exact same 3-point summariser as the client.
let SI_SUMMARY = null;
try {
    const require = createRequire(import.meta.url);
    const app = require('../app.js');
    SI_SUMMARY = app && app.SI_SUMMARY ? app.SI_SUMMARY : null;
} catch (e) {
    SI_SUMMARY = null;
}

function summaryList(topic) {
    if (!SI_SUMMARY) return '';
    try {
        const pts = SI_SUMMARY.points(topic);
        if (!pts || !pts.length) return '';
        return '<ul>' + pts.map(p => '<li>' + p + '</li>').join('') + '</ul>';
    } catch (e) {
        return '';
    }
}

export default async function handler(req, res) {
    // Get the article ID from the URL
    const { id } = req.query;

    try {
        // Read your local news.json file (or you can fetch from Supabase here)
        const dataPath = path.join(process.cwd(), 'data', 'news.json');
        const jsonData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

        // Find the specific topic
        const topic = jsonData.topics.find(t => t.id === id);

        if (!topic) {
            // If topic not found, return basic HTML
            return res.status(404).send('<h1>Topic not found</h1>');
        }

        const points = summaryList(topic);

        // Build the HTML specifically for bots
        const html = `
<!doctype html>
<html lang="en-IN">
<head>
    <meta charset="utf-8">
    <title>${topic.title} · SanjanaIAS</title>
    <meta name="description" content="${topic.summary || topic.whyItMatters}">
    <meta name="robots" content="index, follow">
    
    <!-- Open Graph for WhatsApp, LinkedIn, Twitter -->
    <meta property="og:type" content="article">
    <meta property="og:title" content="${topic.title}">
    <meta property="og:description" content="${topic.summary || topic.whyItMatters}">
    <meta property="og:image" content="https://sanjanaias.vercel.app/logo.png">
    <meta property="og:url" content="https://sanjanaias.vercel.app/article/${id}">
    
    <meta name="twitter:card" content="summary_large_image">
</head>
<body>
    <!-- This text is what AI models and Search Engines will read -->
    <h1>${topic.title}</h1>
    <p><strong>Region:</strong> ${topic.region}</p>
    <p><strong>Category:</strong> ${topic.category}</p>
    <p><strong>GS Papers:</strong> ${(topic.gsPapers || []).join(', ')}</p>
    
    <h2>Summary</h2>
    ${points || `<p>${topic.summary}</p>`}
    
    <h2>Why it matters for UPSC</h2>
    <p>${topic.whyItMatters || ''}</p>
    
    ${topic.sections && topic.sections.background ? `<h2>Background</h2><p>${topic.sections.background}</p>` : ''}
    ${topic.sections && topic.sections.india ? `<h2>India's Perspective</h2><p>${topic.sections.india}</p>` : ''}
    
    <hr>
    <a href="https://sanjanaias.vercel.app/article/${id}">Read the full interactive version on SanjanaIAS</a>
</body>
</html>
        `;

        // Send the HTML to the bot
        res.setHeader('Content-Type', 'text/html');
        res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate');
        return res.status(200).send(html);

    } catch (error) {
        console.error(error);
        return res.status(500).send('<h1>Server Error</h1>');
    }
}