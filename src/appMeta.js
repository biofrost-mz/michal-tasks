import { tagsTitle } from "./context/tagPilot.js";
import { APP_LANGUAGE } from "./locale.js";

export const APP_NAME = "Zentero";
export const APP_VERSION = "2.20.0";
export const APP_RELEASE_DATE = "2026-12-22";

export const PAGE_TITLES = {
  dashboard: "Přehled",
  tasks: "Úkoly",
  projects: "Projekty",
  "project-detail": "Projekt",
  timeline: "Plán",
  tags: tagsTitle,
  notes: "Poznámky",
  "workspace-settings": "Nastavení",
  "user-profile": "Nastavení",
  admin: "Systém & Admin",
};

export function getDocumentTitle(page) {
  const pageTitle = PAGE_TITLES[page];
  return pageTitle ? `${pageTitle} | ${APP_NAME}` : APP_NAME;
}

export function applyDocumentMetadata(page, doc = globalThis.document) {
  if (!doc) return;
  doc.documentElement.lang = APP_LANGUAGE;
  doc.title = getDocumentTitle(page);
}
