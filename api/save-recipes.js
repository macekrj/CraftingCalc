// api/save-recipes.js
import { kv } from '@vercel/kv';

/** POST – body = whole recipe tree (category → [ … ]) */
export async function POST(request) {
    try {
        const data = await request.json(); // throws if not JSON
        // Optional: quick validation (must be an object)
        if (typeof data !== 'object' || data === null) {
            throw new Error('Invalid payload – expected an object');
        }

        await kv.set('recipes', data);
        return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
    } catch (err) {
        console.error('❌ save‑recipes error:', err);
        return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
        });
    }
}
