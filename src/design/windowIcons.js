// Piktogram v hlavičce okna podle názvu. Okno si ho může určit samo přes prop icon.
import {
  Activity, ArrowDownUp, ArrowUpRight, CalendarCheck, CheckCheck, FolderPlus, Layers, Search, Star, Sun,
  AlignLeft, Bell, BellOff, CalendarDays, Circle, Clock, Ellipsis, Flag, Folder, Hourglass, LayoutGrid, ListChecks, Mail,
  NotebookPen, Paperclip, Pencil, Plus, Repeat, SlidersHorizontal, Sparkles, Tag, Timer, UserPlus, UserRound, Users, Zap,
} from "lucide-react";

export const windowIcons = {
  "Úkol": ListChecks, "Naplánovat": CalendarCheck, "Zobrazení": LayoutGrid, "Seskupit podle": Layers, "Hromadná úprava": CheckCheck,
  "Štítky": Tag, "Štítek": Tag, "Priorita": Flag, "Stav": Circle, "Projekt": Folder,
  "Termín": CalendarDays, "Termín závazku": CalendarDays, "Opakování": Repeat, "Připomínka": Bell, "Odložit úkol": BellOff,
  "Odhad": Timer, "Odhad práce": Timer, "Popis": AlignLeft, "Upravit popis": AlignLeft, "Podúkoly": ListChecks,
  "Poznámky": NotebookPen, "Přílohy": Paperclip, "Osoba": UserRound, "Řešitel": UserRound, "Přidat osobu": UserPlus, "Lidé": Users,
  "Průběh": Clock, "Komunikace": Mail, "Follow-up": Mail, "Čekání": Hourglass, "AI asistent": Sparkles, "Asistent poznámky": Sparkles,
  "Návrh úkolů z AI": Sparkles, "Návrh z textu": Sparkles, "Možnosti": Ellipsis, "Možnosti položky": Ellipsis, "Možnosti úkolu": Ellipsis,
  "Nový úkol": Plus, "Rychlé přidání": Zap, "Upravit položku": Pencil,
  "Filtry a řazení": SlidersHorizontal, "Filtry a zobrazení": SlidersHorizontal,
  "Všechny filtry": SlidersHorizontal, "Řazení a skupiny": ArrowDownUp, "Přizpůsobit přehled": SlidersHorizontal, "První kroky": ListChecks,
  "Nová poznámka": NotebookPen, "Nový projekt": FolderPlus, "Projekty": Layers, "Hledat": Search, "Aktivita": Activity,
  "Dnešní den": Sun, "Můj den": CalendarCheck, "Plán dne": Sparkles, "Hlavní úkol": Star, "Mám chvíli": Clock, "Dokončené úkoly": CheckCheck,
  "Soustředění": Timer, "Délka soustředění": Timer, "Upravit úkol": Pencil, "Rozdělit zadání": Sparkles, "Převést na úkol": ArrowUpRight,
};
