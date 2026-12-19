import { useEffect, useRef } from "react";
function draw(canvas, dark) {
  const c = canvas.getContext("2d"),
    W = 1440,
    H = 232;
  let seed = 144;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  canvas.width = W * 2;
  canvas.height = H * 2;
  c.scale(2, 2);
  const sky = c.createRadialGradient(943, 122, 10, 943, 122, 620);
  (dark
    ? ["#8db6cd", "#517790", "#294660", "#142b39", "#10252e"]
    : ["#fff2b0", "#ffd28b", "#faa684", "#78a9ad", "#246566"]
  ).forEach((col, i) => sky.addColorStop([0, 0.17, 0.39, 0.73, 1][i], col));
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 100; i++) {
    c.fillStyle = dark ? "#dbfafc99" : "#fffada22";
    c.beginPath();
    c.ellipse(
      rand() * W,
      rand() * 137,
      dark ? rand() * 0.95 : rand() * 90,
      rand() * 1.7,
      0,
      0,
      7,
    );
    c.fill();
  }
  c.fillStyle = dark ? "#eeffff" : "#fffcdc";
  c.shadowColor = c.fillStyle;
  c.shadowBlur = 42;
  c.beginPath();
  c.arc(948, 86, 32, 0, 7);
  c.fill();
  c.shadowBlur = 0;
  function tree(x, y, h) {
    c.beginPath();
    c.moveTo(x, y - h);
    for (let k = 1; k <= 15; k++) {
      c.lineTo(x + k * h * (0.005 + rand() * 0.009), y - h + (k * h) / 15);
      c.lineTo(x + k * h * 0.004, y - h + ((k - 0.6) * h) / 15);
    }
    for (let k = 15; k >= 1; k--) {
      c.lineTo(x - k * h * (0.005 + rand() * 0.009), y - h + (k * h) / 15);
      c.lineTo(x - k * h * 0.004, y - h + ((k - 1) * h) / 15);
    }
    c.fill();
  }
  const colors = dark
    ? [
        "#527489",
        "#3f6075",
        "#2a495d",
        "#203f51",
        "#133344",
        "#0d2935",
        "#091e25",
      ]
    : [
        "#df9f78",
        "#b38874",
        "#728687",
        "#447677",
        "#256064",
        "#124b4d",
        "#083638",
      ];
  colors.forEach((col, k) => {
    const y = (x) =>
      125 +
      k * 20 -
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
    if (k >= 3)
      for (let x = 0; x < W; x += rand() * k * 0.64 + 0.4)
        tree(x, y(x) + 4, 4 + rand() * (k - 2) ** 2 * 2.7);
    if (k === 2) {
      const lake = c.createLinearGradient(0, 154, 0, H);
      lake.addColorStop(0, dark ? "#6c8c9f" : "#ffc897");
      lake.addColorStop(1, dark ? "#2a4456" : "#58989a");
      c.fillStyle = lake;
      c.fillRect(590, 159, 710, 90);
      for (let i = 0; i < 670; i++) {
        const x = 600 + rand() * 680;
        c.fillStyle =
          Math.abs(x - 950) < rand() * 60 ? "#fffbd49e" : "#25485935";
        c.fillRect(x, 159 + rand() * 65, rand() * 30, 0.6);
      }
    }
  });
  c.fillStyle = dark ? "#061b24" : "#082f30";
  for (let x = 0; x < W; x += 4)
    if (x < 705 || x > 1150) tree(x, H + 9, rand() * Math.abs(x - 940) * 0.31);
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
    for (let i = 0; i < 3; i++) pixels.data[j + i] += a;
  }
  c.putImageData(pixels, 0, 0);
}
export function Scene({ dark }) {
  const ref = useRef();
  useEffect(() => draw(ref.current, dark), [dark]);
  return <canvas ref={ref} aria-hidden="true" />;
}
