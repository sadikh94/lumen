import { enqueueRatingRequest, RatingRequestDroppedError } from 'Util/RatingRequestQueue';
export const enqueueBookmarkRequest = async <T>(key: string, execute: () => Promise<T>): Promise<T> => {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try { return await enqueueRatingRequest(key, execute); }
    catch (error) {
      if (!(error instanceof RatingRequestDroppedError) || Date.now() >= deadline) throw error;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
};