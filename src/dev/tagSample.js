import { palette } from "../pages/tags/palette.js";
export const sample = [
  ["Design", 11],
  ["Web", 9],
  ["Klienti", 6],
  ["Obsah", 1],
  ["Schůzky", 14],
  ["Nápady", 3],
  ["Administrativa", 17],
  ["Inspirace", 7],
  ["Osobní", 15],
  ["Výzkum", 10],
].map(([name, i], id) => ({ name, color: palette[i], id: String(id) }));
export const projects = ["Studio Forma", "Zentero", "Kavárna Vlnka", "Osobní"];
export const tasks = [
  ["Připravit návrh nového webu", 0, 1, "012"],
  ["Doladit ikony v mobilní verzi", 1, 1, "01"],
  ["Schválit podobu letního menu", 2, 2, "023"],
  ["Vybrat titulní fotografii", 0, 0, "0137"],
  ["Navrhnout tmavý režim", 1, 0, "05"],
  ["Sjednotit barevnou paletu", 0, 3, "01"],
  ["Připravit podklady pro tisk", 2, 3, "02"],
  ["Vyzkoušet novou typografii", 1, 3, "057"],
  ["Zkontrolovat odkazy v patičce", 1, 0, "1"],
  ["Domluvit konzultaci s Evou", 0, 1, "24"],
  ["Naplánovat focení interiéru", 2, 0, "234"],
  ["Přepsat úvodní text", 0, 2, "13"],
  ["Připravit program porady", 1, 0, "4"],
  ["Poslat fakturu za web", 0, 3, "26"],
  ["Sepsat náměty na články", 2, 0, "35"],
  ["Projít poznámky z workshopu", 1, 3, "4"],
  ["Uložit účtenky", 3, 0, "6"],
].map(([name, p, status, ids]) => ({
  name,
  project: projects[p],
  status,
  ids: [...ids],
}));
