import { describe, expect, test } from "vitest";
import { createAuthorKey, isKnownBot } from "@/github/authors";

const ada = { name: "Ada", email: "ada@example.com", userId: null, login: null };

describe("author keys", () => {
  test("are the same for the same person in one repository", () => {
    expect(createAuthorKey(1, ada)).toBe(
      createAuthorKey(1, { ...ada, name: "Ada L.", email: "Ada@Example.com" }),
    );
  });

  test("follow the GitHub account when the email changes", () => {
    const account = { ...ada, userId: 7, login: "ada" };

    expect(createAuthorKey(1, account)).toBe(
      createAuthorKey(1, { ...account, email: "new@example.com" }),
    );
  });

  test("differ between people and between repositories", () => {
    const keys = [
      createAuthorKey(1, ada),
      createAuthorKey(2, ada),
      createAuthorKey(1, { ...ada, email: "bob@example.com" }),
    ];

    expect(new Set(keys).size).toBe(3);
  });

  test("do not reveal the email", () => {
    expect(createAuthorKey(1, ada)).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("known bots", () => {
  test.each([
    { ...ada, login: "dependabot[bot]" },
    { ...ada, name: "renovate[bot]" },
    { ...ada, name: "Renovate Bot" },
    { ...ada, name: "greenkeeperio-bot" },
    { ...ada, email: "49699333+dependabot[bot]@users.noreply.github.com" },
    { ...ada, login: "semantic-release-bot" },
    { ...ada, name: "GitHub Actions" },
  ])("$name / $login / $email", (author) => {
    expect(isKnownBot(author)).toBe(true);
  });

  test.each(["Abbott", "robotnik", "Talbot", "bot", "Botond"])(
    "%s is a person",
    (name) => {
      expect(isKnownBot({ ...ada, name })).toBe(false);
    },
  );
});
