// api/load-all.js
import { kv } from '@vercel/kv';

// Helper – always return a JSON object
function jsonResponse(data) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** GET – return everything we have stored */
export async function GET() {
  try {
    // kv.get returns the raw value, we ask for JSON parsing
    const recipes = (await kv.get('recipes')) ?? {};
    const resources = (await kv.get('resources')) ?? {};

    return jsonResponse({ recipes, resources, success: true });
  } catch (err) {
    console.error('❌ load‑all error:', err);
    // still return *valid* JSON so the client can handle it
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
