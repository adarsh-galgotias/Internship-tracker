/**
 * Resilient Write Queue with Exponential Backoff Retry
 *
 * Ensures all Google Sheets write operations are:
 * 1. Serialized — prevents concurrent write conflicts on the same sheet
 * 2. Retried — automatically retries failed writes (429, 500, 503 errors)
 * 3. Never lost — operations stay in the queue until they succeed or hit max retries
 *
 * Usage:
 *   await writeQueue.enqueue(() => sheet.addRow(data));
 */

const MAX_RETRIES = 4;
const BASE_DELAY_MS = 1000; // 1 second
const MAX_DELAY_MS = 16000; // 16 seconds

interface QueueItem {
  operation: () => Promise<any>;
  resolve: (value: any) => void;
  reject: (error: any) => void;
  retries: number;
  label: string;
}

class WriteQueue {
  private queue: QueueItem[] = [];
  private processing = false;

  /**
   * Enqueue a write operation. Returns a Promise that resolves when
   * the write completes successfully, or rejects after all retries are exhausted.
   */
  enqueue<T>(operation: () => Promise<T>, label = 'write'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ operation, resolve, reject, retries: 0, label });
      this.process();
    });
  }

  private async process(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    while (this.queue.length > 0) {
      const item = this.queue.shift()!;
      try {
        const result = await item.operation();
        item.resolve(result);
      } catch (error: any) {
        const status = error?.response?.status || error?.code;
        const isRetryable = status === 429 || status === 500 || status === 503 ||
          error?.message?.includes('Quota exceeded') ||
          error?.message?.includes('RESOURCE_EXHAUSTED') ||
          error?.message?.includes('Rate Limit');

        if (isRetryable && item.retries < MAX_RETRIES) {
          item.retries++;
          const delay = Math.min(BASE_DELAY_MS * Math.pow(2, item.retries - 1), MAX_DELAY_MS);
          console.warn(`⏳ [WriteQueue] Retrying "${item.label}" (attempt ${item.retries}/${MAX_RETRIES}) after ${delay}ms...`);
          await sleep(delay);
          // Re-add to front of queue for immediate retry
          this.queue.unshift(item);
        } else {
          console.error(`❌ [WriteQueue] "${item.label}" failed permanently after ${item.retries} retries:`, error?.message || error);
          item.reject(error);
        }
      }
    }

    this.processing = false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** Singleton write queue — all sheet writes go through this */
export const writeQueue = new WriteQueue();
