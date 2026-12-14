import type { Store } from "../../storage/store.js";

const weeklyApplicationGoalKey = "weekly-application-goal";

export function readWeeklyApplicationGoal(store: Store) {
  return store.get(weeklyApplicationGoalKey, 10);
}

export function setWeeklyApplicationGoal(store: Store, goal: number) {
  if (!Number.isInteger(goal) || goal < 1 || goal > 100)
    throw new Error("Choose a weekly goal between 1 and 100.");
  store.set(weeklyApplicationGoalKey, goal);
}
