/* Health check for the container: exits with 0 while the server answers. */
fetch(`http://127.0.0.1:${process.env.PORT || 8000}/api/health`, { signal: AbortSignal.timeout(2500) }).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1));
