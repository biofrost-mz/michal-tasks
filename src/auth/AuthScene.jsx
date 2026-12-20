import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, Clock3, Layers } from "lucide-react";

function draw(canvas, dark) {
  const c = canvas?.getContext?.("2d");
  if (!c) return;
  const W = 1440;
  const H = 460;
  let seed = 144;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  canvas.width = W * 2;
  canvas.height = H * 2;
  c.scale(2, 2);
  c.translate(0, 132);

  const sky = c.createRadialGradient(943, 122, 10, 943, 122, 340);
  (dark
    ? ["#8db6cd", "#517790", "#294660", "#142b39", "#10252e"]
    : ["#fff2b0", "#ffd28b", "#faa684", "#78a9ad", "#246566"]
  ).forEach((col, i) => sky.addColorStop([0, 0.17, 0.39, 0.73, 1][i], col));
  c.fillStyle = sky;
  c.fillRect(0, -132, W, H);

  for (let i = 0; i < 100; i += 1) {
    c.fillStyle = dark ? "#dbfafc99" : "#fffada22";
    c.beginPath();
    c.ellipse(
      rand() * W,
      rand() * 267 - 132,
      dark ? rand() * 0.95 : rand() * 90,
      rand() * 1.7,
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
  }

  c.fillStyle = dark ? "#eeffff" : "#fffcdc";
  c.shadowColor = c.fillStyle;
  c.shadowBlur = 42;
  c.beginPath();
  c.arc(948, 86, 32, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;

  function tree(x, y, h) {
    c.beginPath();
    c.moveTo(x, y - h);
    for (let k = 1; k <= 15; k += 1) {
      c.lineTo(x + k * h * (0.005 + rand() * 0.009), y - h + (k * h) / 15);
      c.lineTo(x + k * h * 0.004, y - h + ((k - 0.6) * h) / 15);
    }
    for (let k = 15; k >= 1; k -= 1) {
      c.lineTo(x - k * h * (0.005 + rand() * 0.009), y - h + (k * h) / 15);
      c.lineTo(x - k * h * 0.004, y - h + ((k - 1) * h) / 15);
    }
    c.fill();
  }

  const colors = dark
    ? ["#527489", "#3f6075", "#2a495d", "#203f51", "#133344", "#0d2935", "#091e25"]
    : ["#df9f78", "#b38874", "#728687", "#447677", "#256064", "#124b4d", "#083638"];

  colors.forEach((col, k) => {
    const y = (x) =>
      125 +
      k * 26 -
      Math.abs(x - 940) * (0.17 + 0.012 * k) +
      Math.sin(x * 0.013 + k * 2) * 16 +
      Math.sin(x * 0.024 + k) * 6 +
      Math.sin(x * 0.062) * 2 +
      Math.sin(x * 0.17 + k * 4) * 1.3;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(0, H);
    for (let x = 0; x <= W; x += 1) c.lineTo(x, y(x) + rand() * 2);
    c.lineTo(W, H);
    c.fill();
    if (k >= 3) {
      for (let x = 0; x < W; x += rand() * k * 0.64 + 0.4) {
        tree(x, y(x) + 4, 4 + rand() * (k - 2) ** 2 * 2.7);
      }
    }
    if (k === 2) {
      const lake = c.createLinearGradient(0, 154, 0, H);
      lake.addColorStop(0, dark ? "#6c8c9f" : "#ffc897");
      lake.addColorStop(1, dark ? "#2a4456" : "#58989a");
      c.fillStyle = lake;
      c.fillRect(590, 172, 710, 90);
      for (let i = 0; i < 670; i += 1) {
        const x = 600 + rand() * 680;
        c.fillStyle = Math.abs(x - 950) < rand() * 60 ? "#fffbd49e" : "#25485935";
        c.fillRect(x, 172 + rand() * 65, rand() * 30, 0.6);
      }
    }
  });

  c.fillStyle = dark ? "#061b24" : "#082f30";
  for (let x = 0; x < W; x += 4) {
    if (x < 829 || x > 983) tree(x, 309, 45 + rand() * Math.abs(x - 940) * 0.41);
  }

  c.strokeStyle = "#132e32aa";
  c.lineWidth = 1.6;
  for (const [x, y, r] of [
    [803, 56, 9],
    [828, 41, 6],
    [847, 58, 5],
    [786, 40, 4],
    [864, 46, 3],
  ]) {
    c.beginPath();
    c.moveTo(x - r, y - 3);
    c.quadraticCurveTo(x - 3, y - 3, x, y + 2);
    c.quadraticCurveTo(x + 2, y - 2, x + r, y - 4);
    c.stroke();
  }

  const pixels = c.getImageData(0, 0, W * 2, H * 2);
  for (let j = 0; j < pixels.data.length; j += 4) {
    const a = (rand() - 0.5) * 12;
    for (let i = 0; i < 3; i += 1) pixels.data[j + i] += a;
  }
  c.putImageData(pixels, 0, 0);
}

/**
 * Generated landscape artwork panel + interactive "Můj den" glass preview card
 * matching the zentero-prihlaseni HTML preview.
 */
export default function AuthScene({ dark }) {
  const canvasRef = useRef(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    draw(canvasRef.current, dark);
  }, [dark]);

  return (
    <aside className="ag-brand" aria-label="O aplikaci">
      <canvas ref={canvasRef} className="ag-scene-canvas" aria-hidden="true" />
      <div className="ag-story">
        <p>Úkoly, projekty a poznámky v Zenteru.</p>
      </div>
      <div className="ag-glass">
        <div className="ag-glass-head">
          <b>
            <CalendarDays size={16} aria-hidden="true" />
            Můj den
          </b>
          <span>{done ? 3 : 2} ze 3</span>
        </div>
        <div className="ag-track" aria-hidden="true">
          <i style={{ width: done ? "100%" : "66.67%" }} />
        </div>
        <button
          type="button"
          className="ag-sample-task"
          aria-pressed={done}
          onClick={() => setDone((v) => !v)}
        >
          <span className={`ag-sample-check ${done ? "is-done" : ""}`} aria-hidden="true">
            {done && <Check size={13} strokeWidth={2.5} />}
          </span>
          <span className="ag-sample-text">
            <strong>Dokončit návrh webu</strong>
            <small>
              <Layers size={12} aria-hidden="true" />
              Studio Forma
            </small>
          </span>
          <span className="ag-sample-time">
            <Clock3 size={12} aria-hidden="true" />
            30 min
          </span>
        </button>
      </div>
    </aside>
  );
}
