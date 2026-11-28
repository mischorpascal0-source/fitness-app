const { test } = require("node:test");
const assert = require("node:assert/strict");
const { merge } = require("./account-sync.js");

const diary = (foods, extra = {}) => ({ goals: { steps: 8000, calories: 2200 }, steps: {}, foods, cardio: [], mobility: {}, weights: {}, ...extra });
const food = (id, calories = 100) => ({ id, date: "2026-11-28", meal: "Frühstück", name: "Hafer", calories, protein: 5, carbs: 15, fat: 2 });

test("entries added on two devices are combined", () => {
  const base = diary([food("a")]);
  const result = merge(base, diary([food("a"), food("phone")]), diary([food("a"), food("pc")]));
  assert.deepEqual(result.foods.map(({ id }) => id), ["a", "phone", "pc"]);
});

test("an entry deleted on one device stays deleted", () => {
  const base = diary([food("a"), food("b")]);
  assert.deepEqual(merge(base, diary([food("b")]), diary([food("a"), food("b"), food("c")])).foods.map(({ id }) => id), ["b", "c"]);
  assert.deepEqual(merge(base, diary([food("a"), food("b"), food("c")]), diary([food("b")])).foods.map(({ id }) => id), ["b", "c"]);
});

test("changes to different fields and days are both kept, the current device wins real conflicts", () => {
  const base = diary([], { steps: { "2026-11-27": 4000 } });
  const local = diary([], { steps: { "2026-11-27": 4000, "2026-11-28": 9000 }, goals: { steps: 10000, calories: 2200 } });
  const server = diary([], { steps: { "2026-11-27": 5000 }, goals: { steps: 8000, calories: 2500 } });
  const result = merge(base, local, server);
  assert.deepEqual(result.steps, { "2026-11-27": 5000, "2026-11-28": 9000 });
  assert.deepEqual(result.goals, { steps: 10000, calories: 2500 });
  assert.equal(merge({ value: 1 }, { value: 2 }, { value: 3 }).value, 2);
});

test("first sync without a common base keeps the data of both devices", () => {
  const result = merge({}, { workouts: [{ id: "w1", sets: 3 }], active: null }, { workouts: [{ id: "w2", sets: 4 }], active: null });
  assert.deepEqual(result.workouts.map(({ id }) => id), ["w1", "w2"]);
});

test("a finished workout is not brought back by an older running copy", () => {
  const running = { id: "s1", stage: "overview", paused: false };
  const base = { workouts: [], active: running };
  const finishedHere = { workouts: [{ id: "s1", sets: 5 }], active: null };
  const pausedThere = { workouts: [], active: { ...running, paused: true } };
  assert.deepEqual(merge(base, finishedHere, pausedThere), { workouts: [{ id: "s1", sets: 5 }], active: null });
  assert.deepEqual(merge(base, pausedThere, finishedHere), { workouts: [{ id: "s1", sets: 5 }], active: null });
});

test("lists identified by key, such as strength tests, are merged per key", () => {
  const base = { calibrations: [{ key: "a", weight: 20 }] };
  const result = merge(base, { calibrations: [{ key: "a", weight: 20 }, { key: "b", weight: 30 }] }, { calibrations: [{ key: "a", weight: 25 }] });
  assert.deepEqual(result.calibrations, [{ key: "a", weight: 25 }, { key: "b", weight: 30 }]);
});

test("the merge never changes its inputs", () => {
  const base = diary([food("a")]), local = diary([food("a", 200)]), server = diary([food("a"), food("b")]);
  const copies = JSON.stringify([base, local, server]);
  merge(base, local, server);
  assert.equal(JSON.stringify([base, local, server]), copies);
});
