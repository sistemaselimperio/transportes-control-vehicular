import { describe, expect, it } from "vitest";
import { SPECIAL_DOCUMENT_SPECS } from "./document-kinds";
import { BLANK, blankEmployee, sampleInput } from "./special-sample";

describe("sampleInput", () => {
  it("fills every special document with a blank employee, so its template can be shown before choosing anyone", () => {
    for (const spec of SPECIAL_DOCUMENT_SPECS) {
      const input = sampleInput(spec, []);
      expect(input, spec.key).toBeTruthy();
      expect(() => spec.toText(input as never), spec.key).not.toThrow();
    }
  });

  it("writes blanks where the employee's data goes", () => {
    expect(blankEmployee.fullName).toBe(BLANK);
    expect(blankEmployee.cedula).toBe(BLANK);
    expect(blankEmployee.hireDate).toBeNull();
  });
});
