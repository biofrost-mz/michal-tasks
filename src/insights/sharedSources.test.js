import { expect, it } from "vitest";
import { sharedSources } from "./sharedSources.js";
const space = "w";
const task = id => ({ key: "task/" + id, type: "task", title: id, id });
const a = task("a"), b = task("b"), c = task("c");
const rows = [a,b,c,{key:"project/p",title:"Web"},{key:"contact/f",title:"Firma A"}];
const tags = [{id:"x",name:"Nabídka"},{id:"y",name:"Dokončit"}];
const edge = (item, relation, id) => ({
  workspace_id: space, relation, source_kind:"task", source_id:item.id,
  target_kind: relation === "tagged" ? "tag" : "project", target_id:id,
});
const project = item => edge(item,"belongs_to","p");
const tag = (item,id="x") => edge(item,"tagged",id);
const firm = item => ({workspace_id:space,relation:"linked_to",source_kind:"company",source_id:"f",target_kind:item.type,target_id:item.id});
const run = (edges,items=rows,direct=[]) => sharedSources(edges,space,new Map(items.map(r=>[r.key,r])),tags,[a],direct);

it("nepoužije jedinou vazbu dvakrát ani nepřimíchá data jiného prostoru", () => {
  expect(run([project(a),project(b),project(b),tag(a),{...tag(b),workspace_id:"other"}])).toEqual([]);
});
it("vysvětlí pořadí a nevynutí výběr", () => {
  const edges=[project(a),project(b),tag(a),tag(b),tag(c),firm(a),firm(c)];
  const result=run(edges);
  expect(result.map(x=>x.row)).toEqual([c,b]);
  expect(result[0].reason).toContain("Firma A");
  expect(result[1].reason).toContain("#Nabídka");
  expect(run(edges,rows,[{row:c}]).map(x=>x.row)).toEqual([b]);
  expect(run(edges,[a,b,c])).toEqual([]);
});
it("poznámku doporučí jen pokud je povolená i její zprostředkující vazba", () => {
  const n={key:"note/n",type:"note",id:"n"};
  const edges=[project(a),firm(a),firm(n),{...project(n),source_kind:"note"}];
  expect(run(edges)).toEqual([]);
  expect(run(edges,[...rows,n])[0].row).toBe(n);
});
it("vrátí nejvýše tři položky, při stejné shodě upřednostní otevřené", () => {
  const items = [a,b,c,task("d"),{...task("e"),status:"done",updated:1000}];
  const result=run(items.flatMap(r=>[tag(r),tag(r,"y")]),items);
  expect(result.map(r=>r.row.id)).toEqual(["b","c","d"]);
});
