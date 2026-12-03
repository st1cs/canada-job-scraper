import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { numPages } from "./numPages.js";

describe("numPages", () => {
  let page;
  let moreButton;
  beforeEach(() => {
    moreButton = { evaluate: jest.fn() };
    page = {
      waitForTimeout: jest.fn(),
      $: jest.fn().mockResolvedValue(moreButton),
    };
  });

  it("loads the requested number of additional pages", async () => {
    await numPages(page, 5, 0);
    expect(page.$).toHaveBeenCalledTimes(5);
    expect(page.$).toHaveBeenCalledWith("#moreresultbutton");
    expect(moreButton.evaluate).toHaveBeenCalledTimes(5);
  });
});
