import {
  PostingClosed,
  recheckPosting,
  type Transport,
} from "../../integrations/job-sources/sources.js";
import type { Store } from "../../storage/store.js";

export async function verifyPosting(
  store: Store,
  id: number,
  transport?: Transport,
) {
  const posting = store.job(id);
  try {
    const live = await recheckPosting(posting, transport);
    store.recordAvailability(
      posting,
      live.description ? "active" : "unverified",
    );
    return live;
  } catch (error) {
    store.recordAvailability(
      posting,
      error instanceof PostingClosed ? "closed" : "unverified",
    );
    throw error;
  }
}
