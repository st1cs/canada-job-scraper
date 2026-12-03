import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { displayMessage } from "./displayMessage.js";

describe("displayMessage", () => {
  let page;
  beforeEach(() => {
    page = {
      type: jest.fn(),
      waitForTimeout: jest.fn(),
      click: jest.fn(),
      waitForSelector: jest.fn(),
    };
  });

  it("displays the correct message when both jobTitle and province are provided", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await displayMessage("Software Developer", "Ontario", 1000, page);
    expect(log).toHaveBeenCalledWith("Searching for Software Developer jobs in Ontario 🇨🇦🍁🦫🏒");
    expect(page.click).toHaveBeenCalledWith("#searchButton");
    log.mockRestore();
  });

  it("displays the correct message when only jobTitle is provided", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await displayMessage("Software Developer", "", 1000, page);
    expect(log).toHaveBeenCalledWith("Searching for Software Developer jobs in all of Canada 🇨🇦🍁🦫🏒");
    log.mockRestore();
  });

  it("displays the correct message when only province is provided", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await displayMessage("", "Ontario", 1000, page);
    expect(log).toHaveBeenCalledWith("Searching for all jobs in Ontario 🇨🇦🍁🦫🏒");
    log.mockRestore();
  });

  it("displays the correct message when neither jobTitle nor province are provided", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await displayMessage("", "", 1000, page);
    expect(log).toHaveBeenCalledWith("Searching for all jobs in Canada 🇨🇦🍁🦫🏒");
    log.mockRestore();
  });
});
