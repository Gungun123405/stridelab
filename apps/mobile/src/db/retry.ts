const BUSY = /database is locked|database table is locked|SQLITE_BUSY/i;

const defaultSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/**
 * Two parts of the app (the screens and the background task) can touch the database at
 * the same moment. SQLite then says "busy" for an instant, so we wait a little and try again.
 */
export async function retryWhenBusy<T>(
  operation: () => Promise<T>,
  attempts = 6,
  delayMs = 100,
  sleep: (milliseconds: number) => Promise<void> = defaultSleep
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= attempts || !BUSY.test(String(error))) throw error;
      await sleep(delayMs * attempt);
    }
  }
}
