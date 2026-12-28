import { expect, it } from "vitest";
import { weekContacts } from "./weekContacts.js";
it("nabídne jen propojený kontakt a při nejasnosti neurčuje adresáta", () => {
  const firm = {
    id: "f",
    name: "Elischka",
    workspace_id: "a",
    aliases: ["Vývoj"],
    tasks: [1, 2, 3],
  };
  const person = {
    ...firm,
    id: "p",
    name: "David",
    aliases: [],
    tasks: [1, 2],
  };
  const rows = [1, 2, 3, 4].map((id) => ({
    task: { id, status: "waiting", waitingFor: id === 1 ? "Vývoj" : "" },
    details: [],
  }));
  const labels = weekContacts(
    rows,
    [firm, person, { ...person, id: "x", workspace_id: "b", tasks: [3, 4] }],
    "a",
  );
  expect(labels.map((row) => row.details[0])).toEqual([
    "Ověřit odpověď · Elischka",
    "Upřesnit kontakt",
    "Možný kontakt · Elischka",
    "Upřesnit kontakt",
  ]);
});
