// api/save-resources.js
import { kv } from '@vercel/kv';

/** POST – body = object of resource‑price entries */
export async function POST(request) {
    try {
        const data = await request.json();

        if (typeof data !== 'object' || data === null) {
            throw new Error('Invalid payload – expected an object');
        }

        await kv.set('resources', data);
        return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
    } catch (err) {
        console.error('❌ save‑resources error:', err);
        return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
        });
    }
}
