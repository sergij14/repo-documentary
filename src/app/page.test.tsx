import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import HomePage from "@/app/page";

test("home page names the project in its main heading", () => {
  const html = renderToStaticMarkup(<HomePage />);

  expect(html).toMatch(/<h1[^>]*>Repo Documentary<\/h1>/);
});
