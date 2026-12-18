import { useId } from "react";
export function TrashArt() {
  const id = useId();
  return (
    <svg className="binArt art" viewBox="0 0 310 160" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2=".8" y2="1">
          <stop stopColor="#d0ffe9" stopOpacity=".65" />
          <stop offset="1" stopColor="#2fb889" stopOpacity=".23" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="#8bfacd" opacity=".34">
        <ellipse cx="153" cy="127" rx="117" ry="20" />
        <ellipse cx="153" cy="127" rx="87" ry="14" />
        <path strokeDasharray="3 5" d="M37 95 Q8 38 79 42T179 29T264 52" />
      </g>
      <g transform="rotate(-16 126 80)">
        <rect x="98" y="36" width="57" height="70" rx="8" fill="#d6ffea" />
        <path
          d="M110 51h31m-31 9h20m-20 9h27"
          stroke="#57b294"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <g transform="rotate(13 174 60)">
        <rect x="153" y="27" width="53" height="75" rx="8" fill="#70e7ad" />
        <path
          d="M164 43h28m-28 9h22m-22 9h20"
          stroke="#148467"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <path
        d="M93 75 H211L201 125Q199 135 187 135H117Q105 135 103 125Z"
        fill={"url(#" + id + ")"}
        stroke="#baffdf"
        strokeWidth="1.5"
      />
      <rect
        x="88"
        y="69"
        width="128"
        height="12"
        rx="6"
        fill="#76bfaa"
        stroke="#dcfff2"
      />
      <path
        d="M140 107a13 13 0 1 1 4 11m-4-20v9h9"
        fill="none"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M72 23l3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM238 66l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"
        fill="#ffdc74"
      />
    </svg>
  );
}
