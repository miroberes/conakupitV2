import React from "react";

const base = {
  viewBox: "0 0 20 20",
  fill: "none",
  xmlns: "http://www.w3.org/2000/svg",
  "aria-hidden": true,
  focusable: "false",
};

export function MenuIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M3 6h14M3 10h14M3 14h14"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AddIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M10 4v12M4 10h12"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EditIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M13.5 3.5l3 3L6 17l-4 1 1-4 10.5-10.5z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DeleteIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M4 6h12M8 6V4.5A1.5 1.5 0 019.5 3h1A1.5 1.5 0 0112 4.5V6m-6.5 0l.6 10a1.5 1.5 0 001.5 1.4h3.8a1.5 1.5 0 001.5-1.4l.6-10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShareIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M14 6.5a2.5 2.5 0 10-2.3-3.5L7.6 5.4a2.5 2.5 0 100 3.2l4.1 2.4a2.5 2.5 0 102.3-3.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <circle
        cx="14"
        cy="4.5"
        r="1.7"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <circle cx="5.5" cy="7" r="1.7" stroke="currentColor" strokeWidth="1.3" />
      <circle
        cx="14"
        cy="14.5"
        r="1.7"
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  );
}

export function LogoutIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M8 3H5a1 1 0 00-1 1v12a1 1 0 001 1h3M13 14l4-4-4-4M17 10H7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M7 5l6 5-6 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CatalogIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M4 5h12M4 10h12M4 15h7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="16" cy="15" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CheckMark(props) {
  return (
    <svg viewBox="0 0 14 14" aria-hidden focusable="false" {...props}>
      <path d="M2.5 7.2l3 3 6-6.4" />
    </svg>
  );
}
