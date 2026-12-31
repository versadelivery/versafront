import test from "node:test"
import assert from "node:assert/strict"
import { todayDayKey } from "./day-key.ts"

test("o dia é o do Brasil, mesmo com o relógio já no dia seguinte em UTC", () => {
  assert.equal(todayDayKey(new Date("2027-01-04T01:00:00Z")), "sunday_active")
  assert.equal(todayDayKey(new Date("2027-01-04T03:00:00Z")), "monday_active")
})
