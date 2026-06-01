import type { Tokens } from "./types.ts";

/** A fictional brand artifact used by the demo and tests. Replace with your own. */
export const initialTokens: Tokens = {
  brand: { name: "Northwind", tagline: "Make the hard parts boring." },
  color: { bg: "#0a0a0a", ink: "#f3efe3", accent: "#aba47e" },
  type: { display: "Fraunces", body: "Inter" },
};

export const initialTemplate = [
  `<section style="background:{{color.bg}};color:{{color.ink}}">`,
  `  <h1 style="font-family:{{type.display}}">{{brand.name}}</h1>`,
  `  <p>{{brand.tagline}}</p>`,
  `</section>`,
].join("\n");
