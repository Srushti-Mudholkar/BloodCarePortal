import {daysUntilEligible} from "./donationEligibility.js"

test("returns 0 when there is no previous donation",()=>{
  expect(daysUntilEligible(null)).toBe(0);
})

test("returns 0 when 90+ days have passed since last donation",()=>{
    const ninetyOneDaysAgo = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    expect(daysUntilEligible(ninetyOneDaysAgo)).toBe(0);
})

test("returns remaining days when cooldown is still active",()=>{
  const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  expect(daysUntilEligible(tenDaysAgo)).toBe(80);
})