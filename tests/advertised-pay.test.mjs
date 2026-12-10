import assert from "node:assert/strict";
import test from "node:test";
import { expectedPay } from "../dist/desktop/main/advertised-pay.js";
import { expectedSalaryKey, formAnswers } from "../dist/desktop/main/applications.js";

test("advertised pay uses the midpoint only when the minimum meets the saved amount", () => {
  const hourly = (text, enabled = true) => expectedPay(16, enabled, "hour", text);
  assert.equal(hourly("€16–€20/hour"), "18");
  assert.equal(hourly("Vergütung: 16,50 bis 19,00 € brutto pro Stunde."), "17.75");
  assert.equal(hourly("You earn €18 per hour."), "18");
  assert.equal(hourly("Hourly pay: from EUR 19"), "19");
  assert.equal(hourly("Hourly pay: between €16 and €22"), "19");
  assert.equal(hourly("€14–€20/hour"), "16");
  assert.equal(hourly("€16–€20/hour", false), "16");
  assert.equal(hourly("Up to €22 per hour."), "16");
  assert.equal(hourly("€25 net per hour."), "16");
  assert.equal(hourly("€18–€20/hour\n€22–€24/hour"), "16");
  assert.equal(hourly("USD 18–22 per hour"), "16");
  assert.equal(hourly("USD 18–€22 per hour"), "16");
  assert.equal(hourly("€50,000 per year."), "16");
  assert.equal(expectedPay(null, true, "hour", "€20/hour"), "");
});

test("the job type and saved opt-in control expected pay in application answers", () => {
  const answers = {
    availability: "immediate",
    annualSalary: 46000,
    hourlySalary: 16,
    extra: {},
  };
  const posting = "Jahresgehalt: 46.000 bis 55.000 Euro brutto im Jahr.\n€17–€19 per hour.";
  assert.equal(formAnswers(answers, "Vollzeit", undefined, posting).annualSalary, "50500");
  assert.equal(formAnswers(answers, "Werkstudent", undefined, posting).hourlySalary, "18");
  assert.equal(formAnswers(answers, "Vollzeit", undefined, posting).hourlySalary, "");
  const fixed = { ...answers, useAdvertisedAnnualPay: false };
  assert.equal(formAnswers(fixed, "Vollzeit", undefined, posting).annualSalary, "46000");
  assert.equal(expectedPay(46000, true, "year", "EUR 46–55k p.a."), "50500");
  assert.equal(expectedPay(46000, true, "year", "Annual salary: €4000 per month"), "46000");
  assert.equal(expectedSalaryKey("Expected gross pay per hour", "Teilzeit"), "hourlySalary");
  assert.equal(expectedSalaryKey("Gehaltsvorstellung (brutto)", "Vollzeit"), "annualSalary");
  assert.equal(expectedSalaryKey("Current annual salary", "Vollzeit"), undefined);
  assert.equal(expectedSalaryKey("Bisheriges Jahresgehalt", "Vollzeit"), undefined);
});
