/**
 * Reports external API failures to the Vite dev server terminal (/api/dev-log)
 * so backend/terminal logs show API errors immediately during local & Docker runs.
 */
export function reportApiFailure(service: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[${service}] ${message}`);

  if (typeof fetch === 'undefined') return;
  try {
    void fetch('/api/dev-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service,
        message,
        timestamp: new Date().toISOString(),
      }),
    }).catch(() => {
      // Ignore in static/production builds where /api/dev-log is not mounted
    });
  } catch {
    // ignore
  }
}
