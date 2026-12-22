interface CloudflareEnv {
  GEMINI_API_KEY?: string;
}

interface PagesContext {
  env: CloudflareEnv;
}

const API_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const configured = Boolean(context.env.GEMINI_API_KEY?.trim());
  return new Response(
    JSON.stringify({
      configured,
      service: 'ABHAYA AI Guardian',
    }),
    {
      status: 200,
      headers: API_HEADERS,
    }
  );
}
