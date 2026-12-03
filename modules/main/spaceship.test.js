import { describe, expect, it, jest } from "@jest/globals";
import { spaceship } from "./spaceship.js";

describe("spaceship", () => {
  it("logs progress for the supplied job index", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await spaceship(5, 0);
    expect(log).toHaveBeenCalledWith("Loading job 1 of 5🚀");
    log.mockRestore();
  });
});
