import { action, badge, card, authFooter, hero, message } from "../functions/_shared/brand.ts";

const app = "https://tasks.zichmichal.cz";
const templates = {
  confirmation: {
    subject: "Potvrďte e-mail pro Zentero",
    heading: "Vítejte v aplikaci Zentero",
    icon: "MailCheck",
    text: "Děkujeme za registraci. Potvrďte prosím svůj e-mail, aby se váš účet aktivoval.",
    button: "Potvrdit e-mail",
    expiry: "Odkaz je časově omezený.",
    note: "Pokud jste si účet nevytvářeli vy, tento e-mail ignorujte.",
  },
  magic_link: {
    subject: "Váš přihlašovací odkaz do Zentero",
    heading: "Přihlášení do Zentero",
    icon: "KeyRound",
    text: "Kliknutím na tlačítko se bezpečně přihlásíte bez hesla.",
    button: "Přihlásit se",
    expiry: "Odkaz je jednorázový a brzy vyprší. Otevřete ho ideálně ve stejném prohlížeči, ze kterého jste o přihlášení požádali.",
    note: "Pokud jste o přihlášení nežádali, e-mail ignorujte.",
  },
  recovery: {
    subject: "Obnovení hesla do Zentero",
    heading: "Obnovení hesla",
    icon: "LockKeyhole",
    text: "Přišla žádost o nastavení nového hesla k vašemu účtu Zentero.",
    button: "Nastavit nové heslo",
    expiry: "Odkaz je časově omezený.",
    note: "Pokud jste reset hesla nevyžádali vy, e-mail ignorujte a heslo se nezmění.",
  },
};

export function renderAuth(type: keyof typeof templates) {
  const t = templates[type];
  const body = hero(app,t.heading,badge(app,t.icon)) +
    card(`<p style="font-size:16px;line-height:1.5;margin:0 0 20px">${t.text}</p>`+action("{{ .ConfirmationURL }}",t.button)) +
    authFooter(app,t.note,t.expiry);
  return {subject:t.subject, html:message(t.subject,t.text,body)};
}
