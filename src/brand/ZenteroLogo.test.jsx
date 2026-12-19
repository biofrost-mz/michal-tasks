import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ZenteroLogo, { CLAIM, ZenteroMark } from "./ZenteroLogo.jsx";

describe("ZenteroLogo", () => {
  it("lockup: znak skrytý pro čtečky, nápis má jméno, claim jen na vyžádání", () => {
    const html = renderToStaticMarkup(<ZenteroLogo size={30} />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('aria-label="Zentero"');
    expect(html).toContain("--zb-size:30px");
    expect(html).not.toContain(CLAIM);
    expect(renderToStaticMarkup(<ZenteroLogo claim />)).toContain(CLAIM);
  });
  it("samotný znak má přístupné jméno a dvě cesty", () => {
    const html = renderToStaticMarkup(<ZenteroLogo showWordmark={false} size={20} />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Zentero"');
    expect(html.match(/<path /g)).toHaveLength(2);
  });
  it("varianta se propíše do data-variant", () => {
    expect(renderToStaticMarkup(<ZenteroMark variant="mono" />)).toContain('data-variant="mono"');
  });
});
