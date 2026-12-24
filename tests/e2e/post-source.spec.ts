import { expect, test } from "@playwright/test";
import { parsePostSource } from "../../src/lib/postSource";

/**
 * The editor parses on every keystroke and the server parses every published
 * post, so half-typed or unusual source must always come back as something.
 */
test("source that only looks like a heading or fence is still a paragraph", () => {
  for (const source of ["## ", "### ", "##", "####", "```inline```", "````", "## \nnext line"]) {
    expect(parsePostSource(source), JSON.stringify(source)).toEqual([
      { type: "p", text: source.split("\n").map((line) => line.trim()).join(" ") },
    ]);
  }
});

test("a fence takes any language name and ignores the rest of its info string", () => {
  for (const [info, lang] of [
    ["ts", "ts"],
    ['ts title="a.ts"', "ts"],
    ["js {1,3}", "js"],
    ["c#", "c#"],
    [" objective-c ", "objective-c"],
  ]) {
    expect(parsePostSource(`before\n\`\`\`${info}\nx = 1\n\ny = 2\n\`\`\`\nafter`), info).toEqual([
      { type: "p", text: "before" },
      { type: "code", code: "x = 1\n\ny = 2", lang },
      { type: "p", text: "after" },
    ]);
  }
  expect(parsePostSource("```\nplain\n```")).toEqual([{ type: "code", code: "plain" }]);
});

test("headings, lists and quotes keep their meaning", () => {
  expect(parsePostSource("## One ##\n### Two\ntext\nmore\n\n- a\n- b\n\n1. c\n\n> said\n> -- someone")).toEqual([
    { type: "h2", text: "One" },
    { type: "h3", text: "Two" },
    { type: "p", text: "text more" },
    { type: "list", items: ["a", "b"] },
    { type: "list", ordered: true, items: ["c"] },
    { type: "quote", text: "said", cite: "someone" },
  ]);
});
